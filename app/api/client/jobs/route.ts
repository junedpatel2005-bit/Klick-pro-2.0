import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { notifyJobPosted } from "@/lib/marketplace-notifications";
import { emitRealtimeJobPosted } from "@/lib/realtime";
import { encryptRouteToken } from "@/lib/secure-link";
import { syncJobAttachments } from "@/lib/job-attachments-sync";

const milestoneInput = z.object({
  title: z.string().trim().min(1, "Enter a milestone title.").max(160),
  description: z.string().trim().max(1000).optional().nullable(),
  percentage: z.coerce
    .number()
    .int()
    .min(1, "Percentage must be at least 1%.")
    .max(100, "Percentage cannot exceed 100%."),
  validityDays: z.coerce.number().int().min(0).max(30).optional().default(0),
});
const milestonesInput = z.array(milestoneInput).superRefine((milestones, context) => {
  const total = milestones.reduce((sum, milestone) => sum + milestone.percentage, 0);
  if (total > 100) {
    context.addIssue({
      code: "custom",
      message: `Total milestone percentage cannot exceed 100% (currently ${total}%).`,
    });
  }
});

const jobInput = z.object({
  title: z.string().trim().max(160, "Title cannot exceed 160 characters.").optional().or(z.literal("")),
  category: z.string().trim().max(100, "Category cannot exceed 100 characters.").optional().or(z.literal("")),
  description: z.string().trim().max(5000, "Description cannot exceed 5,000 characters.").optional().or(z.literal("")),
  budgetMin: z.coerce
    .number({ error: "Minimum budget must be a number." })
    .int("Minimum budget must be a whole number.")
    .min(1, "Minimum budget must be at least ₹1.")
    .max(10000000, "Minimum budget cannot exceed ₹1,00,00,000.")
    .nullable()
    .optional(),
  budgetMax: z.coerce
    .number({ error: "Maximum budget must be a number." })
    .int("Maximum budget must be a whole number.")
    .min(1, "Maximum budget must be at least ₹1.")
    .max(10000000, "Maximum budget cannot exceed ₹1,00,00,000.")
    .nullable()
    .optional(),
  hourlyRate: z.coerce
    .number({ error: "Hourly rate must be a number." })
    .int("Hourly rate must be a whole number.")
    .min(1, "Hourly rate must be at least ₹1.")
    .max(1000000, "Hourly rate cannot exceed ₹10,00,000.")
    .nullable()
    .optional(),
  totalJobHours: z.coerce
    .number({ error: "Total job hours must be a number." })
    .int("Total job hours must be a whole number.")
    .min(1, "Total job hours must be at least 1.")
    .max(10000, "Total job hours cannot exceed 10,000.")
    .nullable()
    .optional(),
  timingType: z.enum(["FIXED", "HOURLY"], { error: "Select Fixed or Hourly pricing." }).optional(),
  paymentMethod: z.enum(["WALLET", "OFFLINE"], { error: "Select Wallet or Offline payment method." }).optional(),
  urgency: z.enum(["LOW", "MEDIUM", "HIGH"], { error: "Select Low, Medium, or High urgency." }).optional(),
  jobDate: z.string().date("Enter a valid job date (YYYY-MM-DD).").nullable().optional(),
  deadline: z.string().date("Enter a valid deadline date (YYYY-MM-DD).").nullable().optional(),
  workMode: z.enum(["ON_SITE", "REMOTE", "BOTH"], { error: "Select On-site, Remote, or Both." }).optional(),
  locationLabel: z.string().trim().max(100, "Location label is too long.").nullable().optional(),
  locationAddress: z.string().trim().max(300, "Location address is too long.").nullable().optional(),
  locationState: z.string().trim().max(100, "State name is too long.").nullable().optional(),
  locationDistrict: z.string().trim().max(100, "District name is too long.").nullable().optional(),
  locationLat: z.coerce.number({ error: "Invalid latitude." }).min(-90, "Invalid latitude.").max(90, "Invalid latitude.").nullable().optional(),
  locationLng: z.coerce.number({ error: "Invalid longitude." }).min(-180, "Invalid longitude.").max(180, "Invalid longitude.").nullable().optional(),
  attachmentIds: z.array(z.coerce.number().int().positive("Invalid attachment ID.")).max(10, "Maximum 10 attachments allowed.").optional().default([]),
  milestones: milestonesInput.optional().default([]),
  mode: z.enum(["draft", "publish"], { error: "Mode must be either 'draft' or 'publish'." }),
});

async function getClientAuth(request: NextRequest): Promise<
  | { ok: true; user: { id: number; isActive: boolean } }
  | { ok: false; status: 401 | 403; error: string }
> {
  const authHeader = request.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  const token = bearerToken || request.cookies.get(sessionCookie)?.value;
  if (!token) return { ok: false, status: 401, error: "Client sign-in is required." };
  try {
    const session = await verifySession(token);
    if (session.role !== "CLIENT") {
      return { ok: false, status: 403, error: "Client access required." };
    }
    const user = await db.user.findUnique({
      where: { id: session.userId },
      select: { id: true, isActive: true },
    });
    if (!user?.isActive) {
      return { ok: false, status: 403, error: "Account is inactive." };
    }
    return { ok: true, user };
  } catch {
    return { ok: false, status: 401, error: "Client sign-in is required." };
  }
}

function normalized(data: z.infer<typeof jobInput>) {
  const isHourly = data.timingType === "HOURLY";
  const calculatedProjectTotal =
    isHourly && data.hourlyRate && data.totalJobHours ? data.hourlyRate * data.totalJobHours : null;
  const projectTotal =
    calculatedProjectTotal !== null && calculatedProjectTotal <= 10_000_000
      ? calculatedProjectTotal
      : null;
  return {
    title: data.title || null,
    category: data.category || null,
    description: data.description || null,
    budgetMin: isHourly ? projectTotal : (data.budgetMin ?? null),
    budgetMax: isHourly ? projectTotal : (data.budgetMax ?? null),
    hourlyRate: isHourly ? (data.hourlyRate ?? null) : null,
    totalJobHours: isHourly ? (data.totalJobHours ?? null) : null,
    timingType: data.timingType ?? "FIXED",
    paymentMethod: data.paymentMethod ?? "WALLET",
    urgency: data.urgency ?? "MEDIUM",
    workMode: data.workMode ?? "BOTH",
    jobDate: data.jobDate ? new Date(`${data.jobDate}T00:00:00.000Z`) : null,
    deadline: data.deadline ? new Date(`${data.deadline}T00:00:00.000Z`) : null,
    locationLabel: data.locationLabel || null,
    locationAddress: data.locationAddress || null,
    locationState: data.locationState || null,
    locationDistrict: data.locationDistrict || null,
    locationLat: data.locationLat ?? null,
    locationLng: data.locationLng ?? null,
  };
}

async function publishErrors(data: z.infer<typeof jobInput>) {
  const fields: Record<string, string> = {};
  if (!data.title?.trim()) fields.title = "Enter a job title.";
  if (!data.category?.trim()) fields.category = "Choose a category.";
  if (!data.description?.trim()) fields.description = "Describe the work needed.";
  if (!data.deadline) {
    fields.deadline = "Choose a deadline.";
  } else {
    const todayUtc = new Date().toISOString().slice(0, 10);
    if (data.deadline < todayUtc) {
      fields.deadline = "Deadline cannot be in the past.";
    }
  }
  if (data.workMode !== "REMOTE") {
    if (data.locationLat == null || data.locationLng == null) {
      fields.locationMap =
        "Select a location from the search results or drop a pin on the map so professionals can find you nearby.";
    }
    if (!data.locationAddress?.trim()) {
      fields.locationAddress = "You have to enter the complete address manually.";
    }
  }
  if (data.timingType === "HOURLY" && !data.hourlyRate) fields.hourlyRate = "Enter an hourly rate.";
  if (data.timingType === "HOURLY" && !data.totalJobHours)
    fields.totalJobHours = "Enter the total job hours.";
  if (
    data.timingType === "HOURLY" &&
    data.hourlyRate &&
    data.totalJobHours &&
    data.hourlyRate * data.totalJobHours > 10_000_000
  )
    fields.totalJobHours = "Project total cannot exceed ₹1,00,00,000.";
  if (data.timingType !== "HOURLY" && (data.budgetMin == null || data.budgetMax == null))
    fields.budgetMin = "Enter a budget range.";
  if (data.budgetMin != null && data.budgetMax != null && data.budgetMin > data.budgetMax)
    fields.budgetMax = "Maximum budget must be at least the minimum.";
  if (data.jobDate && data.deadline && data.deadline < data.jobDate)
    fields.deadline = "Deadline cannot be before the preferred job date.";
  if (data.category?.trim()) {
    const exists = await db.serviceCategory.findFirst({
      where: { name: { equals: data.category.trim(), mode: "insensitive" } },
      select: { id: true },
    });
    if (!exists) fields.category = "Choose a valid category.";
  }
  if (data.milestones && data.milestones.length > 0) {
    const totalPercentage = data.milestones.reduce((acc, m) => acc + (m.percentage || 0), 0);
    if (totalPercentage > 100) {
      fields.milestones = `Total percentage of all milestones must not exceed 100% (currently ${totalPercentage}%).`;
    }
    const hasEmpty = data.milestones.some((m) => !m.title?.trim());
    if (hasEmpty) {
      fields.milestones = "All milestones must have a title.";
    }
  }
  return fields;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await getClientAuth(request);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const user = auth.user;
    const jobs = await db.clientJob.findMany({
      where: { userId: user.id },
      include: {
        attachments: {
          select: { id: true, storedFileId: true, fileName: true, fileType: true, fileSize: true, previewUrl: true },
          orderBy: { createdAt: "asc" },
        },
        milestones: {
          orderBy: { sortOrder: "asc" },
        },
      },
      orderBy: { updatedAt: "desc" },
    });
    const tracking = await db.projectTracking.findMany({
      where: {
        clientId: user.id,
        jobId: { in: jobs.map((job) => job.id) },
      },
      select: {
        id: true,
        jobId: true,
        status: true,
        request: { select: { bidAmount: true } },
        milestones: {
          select: {
            id: true,
            status: true,
            amount: true,
            validityDays: true,
            releaseAt: true,
            autoReleaseStatus: true,
            payment: { select: { status: true } },
          },
        },
      },
      orderBy: { id: "desc" },
    });
    const proposalCounts = await db.projectRequest.groupBy({
      by: ["jobId"],
      where: {
        clientId: user.id,
        origin: "PROFESSIONAL_PROPOSAL",
        status: { in: ["PENDING", "ACCEPTED"] },
      },
      _count: { id: true },
    });
    // If multiple tracking rows exist, prioritize active projects over completed/closed, then latest id
    const trackingByJob = new Map<number, (typeof tracking)[0]>();
    const sortedTracking = [...tracking].sort((a, b) => {
      const aActive = a.status !== "COMPLETED" && a.status !== "CLOSED";
      const bActive = b.status !== "COMPLETED" && b.status !== "CLOSED";
      if (aActive !== bActive) return aActive ? -1 : 1;
      return b.id - a.id;
    });
    for (const item of sortedTracking) {
      if (!trackingByJob.has(item.jobId)) {
        trackingByJob.set(item.jobId, item);
      }
    }
    const proposalCountByJob = new Map(proposalCounts.map((item) => [item.jobId, item._count.id]));

    return NextResponse.json({
      jobs: jobs.map((job) => {
        const project = trackingByJob.get(job.id);
        const hasActiveValidity = project?.milestones.some(
          (m) =>
            Number(m.validityDays) > 0 &&
            m.payment?.status !== "COMPLETED" &&
            m.autoReleaseStatus !== "RELEASED" &&
            (!m.releaseAt || new Date(m.releaseAt).getTime() > Date.now()),
        );
        // When a client reopens a previously completed/closed job, job.status is reset to "OPEN"
        // while historical ProjectTracking rows keep COMPLETED/CLOSED. Respect job.status === "OPEN"
        // unless there is an active non-completed/non-closed project.
        const isActiveProject =
          Boolean(project) &&
          ((project!.status !== "COMPLETED" && project!.status !== "CLOSED") || hasActiveValidity);
        const status =
          job.status === "OPEN" && !isActiveProject
            ? "OPEN"
            : project
              ? project.status === "COMPLETED" && !hasActiveValidity
                ? "COMPLETED"
                : project.status === "CLOSED" && !hasActiveValidity
                  ? "CLOSED"
                  : "RUNNING"
              : job.status;

        const projectMilestones = project?.milestones ?? [];
        const total = projectMilestones.length;
        const completed = projectMilestones.filter((m) => {
          const inValidity =
            Number(m.validityDays) > 0 &&
            m.payment?.status !== "COMPLETED" &&
            m.autoReleaseStatus !== "RELEASED" &&
            (!m.releaseAt || new Date(m.releaseAt).getTime() > Date.now());
          return (
            (m.status === "APPROVED" || m.status === "COMPLETED") &&
            (m.payment?.status === "COMPLETED" || (m.payment?.status === "FUNDED" && !inValidity))
          );
        }).length;
        const remaining = Math.max(0, total - completed);
        const milestoneStats =
          total > 0
            ? {
                total,
                completed,
                remaining,
              }
            : null;

        return {
          ...job,
          jobToken: encryptRouteToken("job", job.id),
          status,
          projectId: project?.id ?? null,
          projectToken: project?.id ? encryptRouteToken("project", project.id) : null,
          agreedAmount: project?.request?.bidAmount ?? null,
          proposalCount: ["RUNNING", "COMPLETED", "CLOSED"].includes(status)
            ? 0
            : (proposalCountByJob.get(job.id) ?? 0),
          milestoneStats,
        };
      }),
    });
  } catch (error) {
    console.error("Failed to load client jobs:", error);
    return NextResponse.json({ error: "Failed to load jobs." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getClientAuth(request);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const user = auth.user;
    const parsed = jobInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const flattened = parsed.error.flatten().fieldErrors;
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message || "Please review the job details.",
          fields: flattened,
        },
        { status: 400 },
      );
    }
    const fields = parsed.data.mode === "publish" ? await publishErrors(parsed.data) : {};
    if (Object.keys(fields).length)
      return NextResponse.json(
        { error: "Please correct the highlighted fields.", fields },
        { status: 400 },
      );

    let rawMilestones = (parsed.data.milestones || []).filter((m) => m.title?.trim());
    if (parsed.data.mode === "publish" && rawMilestones.length === 0) {
      rawMilestones = [
        {
          title: "Project Completion",
          description: "Full project delivery and completion",
          percentage: 100,
          validityDays: 0,
        },
      ];
    }
    const normalizedJob = normalized(parsed.data);
    const budgetRef = normalizedJob.budgetMax;
    const preparedMilestones = rawMilestones.map((m, index) => ({
      title: m.title.trim(),
      description: m.description?.trim() || null,
      percentage: m.percentage,
      validityDays: m.validityDays ?? 0,
      amount: budgetRef ? Math.round((budgetRef * m.percentage) / 100) : null,
      sortOrder: index,
    }));

    const createdJob = await db.clientJob.create({
      data: {
        userId: user.id,
        ...normalizedJob,
        status: parsed.data.mode === "publish" ? "OPEN" : "DRAFT",
        milestones: {
          create: preparedMilestones,
        },
      },
      include: {
        milestones: {
          orderBy: { sortOrder: "asc" },
        },
      },
    });

    if (parsed.data.attachmentIds.length > 0) {
      await syncJobAttachments(createdJob.id, user.id, parsed.data.attachmentIds);
    }

    const job =
      (await db.clientJob.findUnique({
        where: { id: createdJob.id },
        include: {
          attachments: {
            select: {
              id: true,
              storedFileId: true,
              fileName: true,
              fileType: true,
              fileSize: true,
              previewUrl: true,
            },
            orderBy: { createdAt: "asc" },
          },
          milestones: {
            orderBy: { sortOrder: "asc" },
          },
        },
      })) ?? createdJob;

    if (job.status === "OPEN") {
      emitRealtimeJobPosted({
        jobId: job.id,
        category: job.category ?? undefined,
        title: job.title ?? undefined,
      });
      try {
        await notifyJobPosted(job);
      } catch (notifyErr) {
        console.error("Failed to dispatch job posted notification:", notifyErr);
      }
    }

    return NextResponse.json({ job }, { status: 201 });
  } catch (error) {
    console.error("Failed to create job:", error);
    return NextResponse.json(
      { error: "Failed to post job. Please check all details and try again." },
      { status: 500 },
    );
  }
}
