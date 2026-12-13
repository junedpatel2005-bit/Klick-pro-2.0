import "server-only";
import { db } from "@/lib/db";
import { notifyContractAwarded, notifyUsers } from "@/lib/marketplace-notifications";
import { emitRealtimeProjectUpdate, emitRealtimeProposalNew } from "@/lib/realtime";
import { buildEncryptedAppPath, encryptRouteToken } from "@/lib/secure-link";

type Actor = { userId: number; role: "CLIENT" | "PROFESSIONAL" };
type CounterInput = {
  bidAmount: number;
  hourlyRate?: number;
  totalJobHours?: number;
  duration: string;
  message: string;
};

type ActionResult =
  | { error: string; status: number }
  | { ok: true; status: "REJECTED" }
  | { ok: true; request: Awaited<ReturnType<typeof db.projectRequest.update>> }
  | {
      ok: true;
      project: Awaited<ReturnType<typeof db.projectTracking.create>> & { projectToken: string };
    };

export function determineLastActorRole(
  origin: string,
  latestSenderRole?: string | null,
): "CLIENT" | "PROFESSIONAL" {
  if (latestSenderRole === "CLIENT" || latestSenderRole === "PROFESSIONAL") {
    return latestSenderRole;
  }
  return origin === "CLIENT_HIRE" ? "CLIENT" : "PROFESSIONAL";
}

async function resolveLastActorRole(
  client: Pick<typeof db, "projectNegotiation">,
  request: { id: number; origin: string },
): Promise<"CLIENT" | "PROFESSIONAL"> {
  const latestNegotiation = await client.projectNegotiation.findFirst({
    where: { requestId: request.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { senderRole: true },
  });
  return determineLastActorRole(request.origin, latestNegotiation?.senderRole);
}

export async function respondToProjectRequest(
  requestId: number,
  actor: Actor,
  action: "accept" | "reject" | "counter",
  counterInput?: CounterInput,
): Promise<ActionResult> {
  const where =
    actor.role === "CLIENT"
      ? { id: requestId, clientId: actor.userId, status: "PENDING" as const }
      : { id: requestId, professionalId: actor.userId, status: "PENDING" as const };
  const hireRequest = await db.projectRequest.findFirst({ where });
  if (!hireRequest) return { error: "This request is no longer available.", status: 409 as const };

  const otherPartyId = actor.role === "CLIENT" ? hireRequest.professionalId : hireRequest.clientId;
  const job = await db.clientJob.findUnique({
    where: { id: hireRequest.jobId },
    select: {
      id: true,
      title: true,
      status: true,
      userId: true,
      timingType: true,
      milestones: {
        orderBy: { sortOrder: "asc" },
        select: { title: true, description: true, amount: true, percentage: true, sortOrder: true, validityDays: true },
      },
    },
  });

  if (action === "reject") {
    const declined = await db.projectRequest.updateMany({
      where: { ...where, status: "PENDING" },
      data: { status: "REJECTED" },
    });
    if (declined.count !== 1) {
      return { error: "This request is no longer available.", status: 409 as const };
    }
    await notifyUsers([otherPartyId], {
      type: "REQUEST_DECLINED",
      title: `${job?.title ?? "Project"} · Request Declined`,
      description: `Your request for ${job?.title ?? "the job"} was declined.`,
      href: buildEncryptedAppPath("job", hireRequest.jobId),
    });
    emitRealtimeProposalNew([hireRequest.clientId, hireRequest.professionalId], {
      jobId: hireRequest.jobId,
    });
    return { ok: true, status: "REJECTED" as const };
  }

  if (action === "counter") {
    if (!job || job.status !== "OPEN") {
      return { error: "This job is no longer available for counter-offers.", status: 409 as const };
    }
    if (!counterInput)
      return { error: "Counter offer details are required.", status: 400 as const };
    const hourlyProjectTotal =
      job?.timingType === "HOURLY" && counterInput.hourlyRate && counterInput.totalJobHours
        ? counterInput.hourlyRate * counterInput.totalJobHours
        : null;
    if (job?.timingType === "HOURLY" && hourlyProjectTotal === null)
      return { error: "Enter both an hourly rate and total job hours.", status: 400 as const };
    if (hourlyProjectTotal !== null && hourlyProjectTotal > 10_000_000)
      return { error: "Project total is too high.", status: 400 as const };
    const bidAmount = hourlyProjectTotal ?? counterInput.bidAmount;

    const counterOutcome = await db.$transaction(async (tx) => {
      const currentRequest = await tx.projectRequest.findFirst({ where });
      if (!currentRequest) {
        return { error: "This request is no longer available.", status: 409 as const };
      }
      const lastActorRole = await resolveLastActorRole(tx, currentRequest);
      if (lastActorRole === actor.role) {
        return {
          error: "Waiting for the other party to respond before sending another counter-offer.",
          status: 409 as const,
        };
      }
      const sameHourlyTerms =
        job?.timingType === "HOURLY" &&
        counterInput.hourlyRate === currentRequest.hourlyRate &&
        counterInput.totalJobHours === currentRequest.totalJobHours;
      if (job?.timingType === "HOURLY" ? sameHourlyTerms : bidAmount === currentRequest.bidAmount) {
        return {
          error: `Counter-offer amount cannot be the same as the current bid amount (₹${currentRequest.bidAmount.toLocaleString()}). Please propose a different amount.`,
          status: 400 as const,
        };
      }
      await tx.projectNegotiation.create({
        data: {
          requestId,
          jobId: currentRequest.jobId,
          clientId: currentRequest.clientId,
          professionalId: currentRequest.professionalId,
          senderId: actor.userId,
          senderRole: actor.role,
          bidAmount,
          hourlyRate: job?.timingType === "HOURLY" ? counterInput.hourlyRate : null,
          totalJobHours: job?.timingType === "HOURLY" ? counterInput.totalJobHours : null,
          duration: counterInput.duration,
          message: counterInput.message,
          previousBidAmount: currentRequest.bidAmount,
          previousHourlyRate: currentRequest.hourlyRate,
          previousTotalJobHours: currentRequest.totalJobHours,
          previousDuration: currentRequest.duration,
          previousMessage: currentRequest.coverLetter,
        },
      });
      const updated = await tx.projectRequest.update({
        where: { id: requestId },
        data: {
          bidAmount,
          hourlyRate: job?.timingType === "HOURLY" ? counterInput.hourlyRate : null,
          totalJobHours: job?.timingType === "HOURLY" ? counterInput.totalJobHours : null,
          duration: counterInput.duration,
          coverLetter: counterInput.message,
        },
      });
      return { ok: true as const, request: updated };
    });

    if ("error" in counterOutcome) return counterOutcome;

    await notifyUsers([otherPartyId], {
      type: "REQUEST_COUNTERED",
      title: `${job?.title ?? "Project"} · New Counter-Offer`,
      description: `New terms proposed for ${job?.title ?? "the job"}: ₹${bidAmount.toLocaleString()}.`,
      href: buildEncryptedAppPath("job", hireRequest.jobId),
    });
    emitRealtimeProposalNew([hireRequest.clientId, hireRequest.professionalId], {
      jobId: hireRequest.jobId,
    });
    return { ok: true, request: counterOutcome.request };
  }

  // accept — only the party who did NOT send the initial request / latest counter-offer may accept
  if (!job || job.status !== "OPEN" || job.userId !== hireRequest.clientId)
    return { error: "This job is no longer available to hire for.", status: 409 as const };

  const acceptOutcome = await db.$transaction(async (tx) => {
    const currentRequest = await tx.projectRequest.findFirst({ where });
    if (!currentRequest) {
      return { error: "This request is no longer available.", status: 409 as const };
    }
    const lastActorRole = await resolveLastActorRole(tx, currentRequest);
    if (lastActorRole === actor.role) {
      return {
        error: "You cannot accept your own offer. Wait for the other party to respond.",
        status: 409 as const,
      };
    }

    const closed = await tx.clientJob.updateMany({
      where: { id: currentRequest.jobId, userId: currentRequest.clientId, status: "OPEN" },
      data: { status: "CLOSED" },
    });
    if (closed.count !== 1) {
      return { error: "This job is no longer available to hire for.", status: 409 as const };
    }

    const claimedRequest = await tx.projectRequest.updateMany({
      where: { id: requestId, status: "PENDING" },
      data: { status: "ACCEPTED" },
    });
    if (claimedRequest.count !== 1) {
      throw new Error("REQUEST_STATE_CHANGED");
    }

    await tx.projectRequest.updateMany({
      where: { jobId: currentRequest.jobId, status: "PENDING", id: { not: requestId } },
      data: { status: "REJECTED" },
    });

    const createdTracking = await tx.projectTracking.create({
      data: {
        requestId,
        jobId: currentRequest.jobId,
        clientId: currentRequest.clientId,
        professionalId: currentRequest.professionalId,
        status: "READY_TO_START",
      },
    });
    if (job.milestones.length > 0) {
      const totalPercentage = job.milestones.reduce((sum, m) => sum + (m.percentage || 0), 0);
      let allocatedAmount = 0;
      const projectMilestonesData = job.milestones.map((milestone, index) => {
        const isLast = index === job.milestones.length - 1;
        const milestonePct =
          milestone.percentage || (totalPercentage > 0 ? 0 : 100 / job.milestones.length);
        const computedAmount =
          totalPercentage > 0
            ? Math.round((currentRequest.bidAmount * milestonePct) / totalPercentage)
            : Math.round(currentRequest.bidAmount / job.milestones.length);

        const minFloor = currentRequest.bidAmount === 0 ? 0 : 1;
        const amount = isLast
          ? Math.max(minFloor, currentRequest.bidAmount - allocatedAmount)
          : Math.max(minFloor, computedAmount);

        allocatedAmount += amount;

        return {
          trackingId: createdTracking.id,
          clientId: currentRequest.clientId,
          professionalId: currentRequest.professionalId,
          title: milestone.title,
          description: milestone.description,
          amount,
          validityDays: milestone.validityDays ?? 0,
          status: "UPCOMING" as const,
        };
      });

      await tx.projectMilestone.createMany({
        data: projectMilestonesData,
      });
    } else {
      await tx.projectMilestone.create({
        data: {
          trackingId: createdTracking.id,
          clientId: currentRequest.clientId,
          professionalId: currentRequest.professionalId,
          title: "Project Completion",
          description: "Full project delivery and completion",
          amount: currentRequest.bidAmount,
          validityDays: 0,
          status: "UPCOMING",
        },
      });
    }
    await tx.projectTimelineEvent.create({
      data: {
        trackingId: createdTracking.id,
        actorId: actor.userId,
        actorRole: actor.role,
        type: "OFFER_ACCEPTED",
        title: "Offer accepted / Project started",
        description: `${actor.role === "CLIENT" ? "The client" : "The professional"} accepted the terms.`,
      },
    });

    return { ok: true as const, project: createdTracking, request: currentRequest };
  }).catch((err: unknown) => {
    if (err instanceof Error && err.message === "REQUEST_STATE_CHANGED") {
      return { error: "This request is no longer available.", status: 409 as const };
    }
    throw err;
  });

  if ("error" in acceptOutcome) return acceptOutcome;
  const tracking = acceptOutcome.project;
  const acceptedRequest = acceptOutcome.request;

  try {
    await notifyContractAwarded({
      projectId: tracking.id,
      jobId: acceptedRequest.jobId,
      jobTitle: job.title,
      clientId: acceptedRequest.clientId,
      professionalId: acceptedRequest.professionalId,
      bidAmount: acceptedRequest.bidAmount,
      duration: acceptedRequest.duration,
    });
  } catch (notifyErr) {
    console.error("Failed to dispatch notifyContractAwarded:", notifyErr);
  }

  emitRealtimeProposalNew([acceptedRequest.clientId, acceptedRequest.professionalId], {
    jobId: acceptedRequest.jobId,
  });
  emitRealtimeProjectUpdate([acceptedRequest.clientId, acceptedRequest.professionalId], {
    projectId: tracking.id,
  });

  return {
    ok: true,
    project: {
      ...tracking,
      projectToken: encryptRouteToken("project", tracking.id),
    },
  };
}

/**
 * Determines whose "turn" it is on each pending request: the role of whoever sent the most
 * recent counter-offer, or — if nobody has countered yet — the role of whoever originated
 * the request (so only the counterparty may act on it).
 */
export async function attachLastActorRole<T extends { id: number; origin: string }>(
  items: T[],
): Promise<(T & { lastActorRole: "CLIENT" | "PROFESSIONAL" })[]> {
  if (!items.length) return [];
  const negotiations = await db.projectNegotiation.findMany({
    where: { requestId: { in: items.map((item) => item.id) } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { requestId: true, senderRole: true },
  });
  const latestByRequest = new Map<number, string>();
  for (const negotiation of negotiations) {
    if (!latestByRequest.has(negotiation.requestId)) {
      latestByRequest.set(negotiation.requestId, negotiation.senderRole);
    }
  }
  return items.map((item) => ({
    ...item,
    lastActorRole: determineLastActorRole(item.origin, latestByRequest.get(item.id)),
  }));
}
