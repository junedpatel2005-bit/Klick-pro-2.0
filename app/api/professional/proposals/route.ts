import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import {
  notifyProposalSubmitted,
  notifyProposalUpdated,
  notifyUsers,
} from "@/lib/marketplace-notifications";
import { attachLastActorRole } from "@/lib/project-request-actions";
import { emitRealtimeProposalNew } from "@/lib/realtime";
import { encryptRouteToken, resolveRouteEntityId } from "@/lib/secure-link";

const proposalSchema = z.object({
  jobId: z.union([
    z.number({ error: "A valid job ID is required." }).int().positive(),
    z.string().trim().min(1, "A valid job ID is required."),
  ]),
  bidAmount: z
    .number({ error: "Bid amount must be a whole number." })
    .int("Bid amount must be a whole number.")
    .positive("Bid amount must be greater than ₹0.")
    .max(10_000_000, "Bid amount cannot exceed ₹1,00,00,000."),
  hourlyRate: z
    .number({ error: "Hourly rate must be a whole number." })
    .int("Hourly rate must be a whole number.")
    .positive("Hourly rate must be greater than ₹0.")
    .max(1_000_000, "Hourly rate cannot exceed ₹10,00,000.")
    .optional(),
  totalJobHours: z
    .number({ error: "Total job hours must be a whole number." })
    .int("Total job hours must be a whole number.")
    .positive("Total job hours must be at least 1.")
    .max(10_000, "Total job hours cannot exceed 10,000.")
    .optional(),
  duration: z
    .string({ error: "Enter a delivery estimate." })
    .trim()
    .min(2, "Delivery estimate must be at least 2 characters.")
    .max(100, "Delivery estimate cannot exceed 100 characters."),
  coverLetter: z
    .string({ error: "Enter a proposal message." })
    .trim()
    .min(10, "Proposal message must be at least 10 characters.")
    .max(5000, "Proposal message cannot exceed 5000 characters."),
});

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(sessionCookie)?.value;
    if (!token)
      return NextResponse.json({ error: "Professional sign-in is required." }, { status: 401 });
    const session = await verifySession(token);
    if (session.role !== "PROFESSIONAL")
      return NextResponse.json({ error: "Professional access required." }, { status: 403 });
    const jobId = resolveRouteEntityId(request.nextUrl.searchParams.get("jobId"), "job", {
      allowNumeric: true,
    });
    if (!jobId)
      return NextResponse.json({ error: "A valid job is required." }, { status: 400 });
    const proposal = await db.projectRequest.findFirst({
      where: { jobId, professionalId: session.userId },
      orderBy: { createdAt: "desc" },
    });
    const [proposalWithActor] = proposal ? await attachLastActorRole([proposal]) : [null];
    const negotiation = proposal
      ? await db.projectNegotiation.findFirst({
          where: { requestId: proposal.id },
          orderBy: { createdAt: "desc" },
          select: {
            senderRole: true,
            previousBidAmount: true,
            previousHourlyRate: true,
            previousTotalJobHours: true,
            previousDuration: true,
            previousMessage: true,
          },
        })
      : null;
    const project = await db.projectTracking.findFirst({
      where: { jobId, professionalId: session.userId },
      select: { id: true },
    });
    return NextResponse.json({
      proposal: proposalWithActor ?? null,
      negotiation,
      projectId: project?.id ?? null,
      projectToken: project?.id ? encryptRouteToken("project", project.id) : null,
    });
  } catch {
    return NextResponse.json({ error: "Unable to load your proposal." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get(sessionCookie)?.value;
    if (!token)
      return NextResponse.json({ error: "Professional sign-in is required." }, { status: 401 });
    const session = await verifySession(token);
    if (session.role !== "PROFESSIONAL")
      return NextResponse.json({ error: "Professional access required." }, { status: 403 });
    const parsed = proposalSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message || "Please provide a price, delivery estimate, and message.",
          field: firstIssue?.path.join(".") || undefined,
          fields: parsed.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }
    const resolvedJobId = resolveRouteEntityId(String(parsed.data.jobId), "job", {
      allowNumeric: true,
    });
    if (!resolvedJobId)
      return NextResponse.json(
        { error: "A valid job is required.", field: "jobId" },
        { status: 400 },
      );
    const job = await db.clientJob.findUnique({ where: { id: resolvedJobId } });
    const startOfTodayUtc = new Date();
    startOfTodayUtc.setUTCHours(0, 0, 0, 0);
    if (
      !job ||
      job.status !== "OPEN" ||
      (job.jobDate != null && job.jobDate > new Date()) ||
      (job.deadline != null && job.deadline < startOfTodayUtc)
    )
      return NextResponse.json(
        { error: "This job is no longer accepting proposals." },
        { status: 409 },
      );
    const [existingProject, existingAccepted] = await Promise.all([
      db.projectTracking.findFirst({
        where: { jobId: job.id, status: { notIn: ["CANCELLED"] } },
        select: { id: true },
      }),
      db.projectRequest.findFirst({
        where: { jobId: job.id, status: "ACCEPTED" },
        select: { id: true },
      }),
    ]);
    if (existingProject || existingAccepted) {
      return NextResponse.json(
        { error: "This job is no longer available because another proposal was accepted." },
        { status: 409 },
      );
    }
    if (job.userId === session.userId)
      return NextResponse.json(
        { error: "You cannot send a proposal to your own job." },
        { status: 403 },
      );
    const pendingDirectHire = await db.projectRequest.findFirst({
      where: {
        jobId: job.id,
        origin: "CLIENT_HIRE",
        status: "PENDING",
      },
      select: { professionalId: true },
    });
    if (pendingDirectHire && pendingDirectHire.professionalId !== session.userId) {
      return NextResponse.json(
        { error: "This job currently has a private direct-hire offer pending with another professional." },
        { status: 409 },
      );
    }
    const hourlyProjectTotal =
      job.timingType === "HOURLY" && parsed.data.hourlyRate && parsed.data.totalJobHours
        ? parsed.data.hourlyRate * parsed.data.totalJobHours
        : null;
    if (job.timingType === "HOURLY" && hourlyProjectTotal === null)
      return NextResponse.json(
        { error: "Enter both an hourly rate and total job hours." },
        { status: 400 },
      );
    if (hourlyProjectTotal !== null && hourlyProjectTotal > 10_000_000)
      return NextResponse.json({ error: "Project total is too high." }, { status: 400 });
    const bidAmount = hourlyProjectTotal ?? parsed.data.bidAmount;
    const existing = await db.projectRequest.findFirst({
      where: {
        jobId: job.id,
        professionalId: session.userId,
        status: { in: ["PENDING", "REJECTED"] },
      },
      orderBy: { updatedAt: "desc" },
      select: { id: true, status: true },
    });

    if (existing) {
      const isReapply = existing.status === "REJECTED";
      const updated = await db.projectRequest.update({
        where: { id: existing.id },
        data: {
          bidAmount,
          hourlyRate: job.timingType === "HOURLY" ? parsed.data.hourlyRate : null,
          totalJobHours: job.timingType === "HOURLY" ? parsed.data.totalJobHours : null,
          duration: parsed.data.duration,
          coverLetter: parsed.data.coverLetter,
          status: "PENDING",
        },
      });
      try {
        if (isReapply) {
          await notifyProposalSubmitted({
            jobId: job.id,
            proposalId: updated.id,
            jobTitle: job.title,
            clientId: job.userId,
            professionalId: session.userId,
            bidAmount,
            duration: parsed.data.duration,
            coverLetter: parsed.data.coverLetter,
          });
        } else {
          await notifyProposalUpdated({
            jobId: job.id,
            proposalId: updated.id,
            jobTitle: job.title,
            clientId: job.userId,
            professionalId: session.userId,
            bidAmount,
            duration: parsed.data.duration,
          });
        }
      } catch (notifyErr) {
        console.error("Failed to dispatch proposal notification:", notifyErr);
      }
      emitRealtimeProposalNew([job.userId], { jobId: job.id });
      return NextResponse.json({ proposal: updated });
    }

    const proposal = await db.projectRequest.create({
      data: {
        jobId: job.id,
        clientId: job.userId,
        professionalId: session.userId,
        bidAmount,
        hourlyRate: job.timingType === "HOURLY" ? parsed.data.hourlyRate : null,
        totalJobHours: job.timingType === "HOURLY" ? parsed.data.totalJobHours : null,
        duration: parsed.data.duration,
        coverLetter: parsed.data.coverLetter,
        status: "PENDING",
        origin: "PROFESSIONAL_PROPOSAL",
      },
    });

    try {
      await notifyProposalSubmitted({
        jobId: job.id,
        proposalId: proposal.id,
        jobTitle: job.title,
        clientId: job.userId,
        professionalId: session.userId,
        bidAmount,
        duration: parsed.data.duration,
        coverLetter: parsed.data.coverLetter,
      });
    } catch (notifyErr) {
      console.error("Failed to dispatch notifyProposalSubmitted:", notifyErr);
    }
    emitRealtimeProposalNew([job.userId], { jobId: job.id });
    return NextResponse.json({ proposal }, { status: 201 });
  } catch (error) {
    console.error("professional.proposal.failed", error);
    return NextResponse.json({ error: "Unable to send your proposal." }, { status: 500 });
  }
}
