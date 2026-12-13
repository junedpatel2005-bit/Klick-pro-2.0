import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import {
  ProjectArchiveDocument,
  type ArchiveEntry,
  type ProjectArchiveData,
} from "@/lib/reports/pdf/ProjectArchiveDocument";
import { pdfResponse, renderReportPdf } from "@/lib/reports/pdf/render";
import { resolveRouteEntityId } from "@/lib/secure-link";
import { capitalizeFirst, capitalizeWords, formatProjectPdfFilename } from "@/lib/utils";
import { isCommissionEnabled } from "@/lib/platform-settings";

export const runtime = "nodejs";

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

function formatDate(value: Date | string | null | undefined) {
  return value ? `${dateFormatter.format(new Date(value))} IST` : "Not recorded";
}

function formatStatus(value: string | null | undefined) {
  return value
    ? capitalizeFirst(
        value
          .replaceAll("_", " ")
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase()),
      )
    : "Not recorded";
}

function formatMoney(amount: number | null | undefined, currency = "INR") {
  if (amount == null) return "Not recorded";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    maximumFractionDigits: 0,
  }).format(amount);
}

function fullName(person: { firstName: string; lastName: string }) {
  return capitalizeWords(`${person.firstName} ${person.lastName}`.trim());
}

function extractFileNames(value: string | null | undefined) {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        if (typeof item === "string") return item;
        if (!item || typeof item !== "object") return null;
        const record = item as Record<string, unknown>;
        const candidate = record.name ?? record.fileName ?? record.filename;
        return typeof candidate === "string" ? candidate : null;
      })
      .filter((item): item is string => Boolean(item));
  } catch {
    return [];
  }
}

function safeFilename(value: string) {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return slug || "completed-project";
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return NextResponse.json({ error: "Sign-in required." }, { status: 401 });

  let session;
  try {
    session = await verifySession(token);
  } catch {
    return NextResponse.json({ error: "Sign-in required." }, { status: 401 });
  }

  const projectId = resolveRouteEntityId((await params).projectId, "project", { allowNumeric: true });
  if (!projectId)
    return NextResponse.json({ error: "Invalid project." }, { status: 400 });

  const project = await db.projectTracking.findUnique({
    where: { id: projectId },
    include: {
      client: {
        select: {
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          address: true,
        },
      },
      professional: {
        select: {
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          professionalCategory: true,
          professionalCity: true,
        },
      },
      job: { include: { attachments: { orderBy: { createdAt: "asc" } } } },
      request: true,
      milestones: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { payment: true } },
      timelineEvents: { orderBy: { createdAt: "asc" } },
      workUploads: { orderBy: { createdAt: "asc" } },
      payments: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  if (
    session.role !== "ADMIN" &&
    session.userId !== project.clientId &&
    session.userId !== project.professionalId
  )
    return NextResponse.json({ error: "Access denied." }, { status: 403 });

  const [
    negotiations,
    revisions,
    completionRequests,
    reviewRequests,
    transactions,
    review,
    dispute,
  ] = await Promise.all([
    db.projectNegotiation.findMany({
      where: { requestId: project.requestId },
      orderBy: { createdAt: "asc" },
    }),
    db.projectRevisionRequest.findMany({
      where: { trackingId: project.id },
      orderBy: { createdAt: "asc" },
    }),
    db.projectCompletionRequest.findMany({
      where: { trackingId: project.id },
      orderBy: { submittedAt: "asc" },
    }),
    db.projectReviewRequest.findMany({
      where: { trackingId: project.id },
      orderBy: { createdAt: "asc" },
    }),
    db.projectTransaction.findMany({
      where: { trackingId: project.id },
      orderBy: { createdAt: "asc" },
    }),
    db.projectReview.findUnique({ where: { trackingId: project.id } }),
    db.projectDispute.findFirst({
      where: { trackingId: project.id },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const [commissionEnabled, disputeMessages] = await Promise.all([
    isCommissionEnabled(),
    dispute
      ? db.projectDisputeMessage.findMany({
          where: { disputeId: dispute.id },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
  ]);

  const clientName = fullName(project.client);
  const professionalName = fullName(project.professional);
  const viewerName =
    session.userId === project.clientId
      ? clientName
      : session.userId === project.professionalId
        ? professionalName
        : "Klick-Pro Administrator";

  const requestEntries = [
    ...revisions.map((item) => ({
      sortDate: item.createdAt,
      entry: {
        title: "Revision Requested",
        meta: formatDate(item.createdAt),
        details: [{ label: "Status", value: formatStatus(item.status) }],
        body: item.note ? capitalizeFirst(item.note) : "No note provided.",
      } satisfies ArchiveEntry,
    })),
    ...completionRequests.map((item) => ({
      sortDate: item.submittedAt,
      entry: {
        title: "Project Completion Requested",
        meta: formatDate(item.submittedAt),
        details: [{ label: "Status", value: formatStatus(item.status) }],
        body: item.note ? capitalizeFirst(item.note) : "No note provided.",
      } satisfies ArchiveEntry,
    })),
    ...reviewRequests.map((item) => ({
      sortDate: item.createdAt,
      entry: {
        title: "Client Review Requested",
        meta: formatDate(item.createdAt),
        body: item.note ? capitalizeFirst(item.note) : "No note provided.",
      } satisfies ArchiveEntry,
    })),
  ]
    .sort((a, b) => a.sortDate.getTime() - b.sortDate.getTime())
    .map((item) => item.entry);

  const reviews: ArchiveEntry[] = [];
  if (review?.rating != null) {
    reviews.push({
      title: `Client Review of ${professionalName}`,
      meta: formatDate(review.clientReviewedAt ?? review.createdAt),
      details: [{ label: "Rating", value: `${review.rating} / 5` }],
      body: [
        review.comment ? capitalizeFirst(review.comment) : "No comment provided.",
        review.professionalResponse
          ? `Professional response: ${capitalizeFirst(review.professionalResponse)}`
          : null,
      ]
        .filter(Boolean)
        .join("\n\n"),
    });
  }
  if (review?.professionalRating != null) {
    reviews.push({
      title: `Professional Review of ${clientName}`,
      meta: formatDate(review.professionalReviewedAt ?? review.createdAt),
      details: [{ label: "Rating", value: `${review.professionalRating} / 5` }],
      body: review.professionalComment ? capitalizeFirst(review.professionalComment) : "No comment provided.",
    });
  }

  const archive: ProjectArchiveData = {
    projectId: project.id,
    title: capitalizeWords(project.job.title?.trim() || "Marketplace Project"),
    status: formatStatus(project.status),
    rawStatus: project.status,
    generatedFor: viewerName,
    completedAt: formatDate(project.completedAt),
    overview: [
      { label: "Category", value: project.job.category ? capitalizeWords(project.job.category) : "Not provided" },
      { label: "Work Mode", value: formatStatus(project.job.workMode) },
      { label: "Payment Method", value: formatStatus(project.job.paymentMethod) },
      { label: "Progress", value: `${project.progress}%` },
      { label: "Posted", value: formatDate(project.job.createdAt) },
      { label: "Proposal Accepted", value: formatDate(project.acceptedAt) },
      { label: "Work Started", value: formatDate(project.startedAt) },
      { label: "Completed", value: formatDate(project.completedAt) },
      { label: "Job Date", value: formatDate(project.job.jobDate) },
      { label: "Deadline", value: formatDate(project.job.deadline) },
      {
        label: "Original Budget",
        value:
          project.job.budgetMin != null || project.job.budgetMax != null
            ? `${formatMoney(project.job.budgetMin)} – ${formatMoney(project.job.budgetMax)}`
            : "Not provided",
      },
      { label: "Agreed Proposal", value: formatMoney(project.request.bidAmount) },
      {
        label: "Location",
        value:
          project.job.locationAddress || project.job.locationLabel
            ? capitalizeWords(project.job.locationAddress ?? project.job.locationLabel ?? "")
            : "Not provided",
      },
      {
        label: "Current / Final Stage",
        value: project.currentStage ? capitalizeWords(project.currentStage) : "Not provided",
      },
    ],
    client: [
      { label: "Name", value: clientName },
      { label: "Email", value: project.client.email },
      { label: "Phone", value: project.client.phone ?? "Not provided" },
      { label: "Address", value: project.client.address ? capitalizeWords(project.client.address) : "Not provided" },
    ],
    professional: [
      { label: "Name", value: professionalName },
      { label: "Email", value: project.professional.email },
      { label: "Phone", value: project.professional.phone ?? "Not provided" },
      {
        label: "Category",
        value: project.professional.professionalCategory
          ? capitalizeWords(project.professional.professionalCategory)
          : "Not provided",
      },
      {
        label: "City",
        value: project.professional.professionalCity
          ? capitalizeWords(project.professional.professionalCity)
          : "Not provided",
      },
    ],
    description: project.job.description ? capitalizeFirst(project.job.description) : undefined,
    proposal: {
      title: `${professionalName}'s Accepted Proposal`,
      meta: `Submitted ${formatDate(project.request.createdAt)}`,
      details: [
        { label: "Bid", value: formatMoney(project.request.bidAmount) },
        { label: "Duration", value: project.request.duration ? capitalizeFirst(project.request.duration) : "Not specified" },
        { label: "Status", value: formatStatus(project.request.status) },
        { label: "Origin", value: formatStatus(project.request.origin) },
        { label: "Last Updated", value: formatDate(project.request.updatedAt) },
      ],
      body: project.request.coverLetter ? capitalizeFirst(project.request.coverLetter) : "No cover letter provided.",
      files: extractFileNames(project.request.attachmentsJson),
    },
    negotiations: negotiations.map((item) => ({
      title: `${formatStatus(item.senderRole)} Counter-Offer`,
      meta: formatDate(item.createdAt),
      details: [
        { label: "Offered Bid", value: formatMoney(item.bidAmount) },
        { label: "Offered Duration", value: item.duration ? capitalizeFirst(item.duration) : "Not changed" },
        { label: "Previous Bid", value: formatMoney(item.previousBidAmount) },
        { label: "Previous Duration", value: item.previousDuration ? capitalizeFirst(item.previousDuration) : "Not recorded" },
      ],
      body: item.message ? capitalizeFirst(item.message) : "",
    })),
    milestones: project.milestones.map((item, index) => ({
      title: `${index + 1}. ${capitalizeWords(item.title)}`,
      meta: formatStatus(item.status),
      details: [
        { label: "Amount", value: formatMoney(item.amount) },
        { label: "Due Date", value: formatDate(item.dueDate) },
        { label: "Submitted", value: formatDate(item.submittedAt) },
        { label: "Approved", value: formatDate(item.approvedAt) },
        {
          label: "Payment",
          value: item.payment ? formatStatus(item.payment.status) : "No payment record",
        },
      ],
      body: item.description ? capitalizeFirst(item.description) : "No description provided.",
    })),
    workUploads: project.workUploads.map((item) => ({
      title: capitalizeWords(item.title),
      meta: formatDate(item.createdAt),
      details: [
        { label: "Round", value: String(item.roundNumber) },
        { label: "Status", value: formatStatus(item.status) },
        {
          label: "Milestone",
          value: item.milestoneId
            ? capitalizeWords(project.milestones.find((m) => m.id === item.milestoneId)?.title ?? "Linked Milestone")
            : "Final / General Upload",
        },
      ],
      body: item.note ? capitalizeFirst(item.note) : "No note provided.",
      files: [item.fileName, ...extractFileNames(item.filesJson)].filter(
        (value, index, values): value is string =>
          Boolean(value) && values.indexOf(value) === index,
      ),
    })),
    requests: requestEntries,
    payments: project.payments.map((item) => {
      const roleSpecificAmounts =
        session.role === "ADMIN"
          ? [
              { label: "Charged", value: formatMoney(item.amount, item.currency) },
              { label: "Base Amount", value: formatMoney(item.baseAmount, item.currency) },
              ...(commissionEnabled && item.clientFeeAmount > 0
                ? [{ label: "Client Fee", value: formatMoney(item.clientFeeAmount, item.currency) }]
                : []),
              {
                label: "Professional Payout",
                value: formatMoney(
                  commissionEnabled ? item.professionalPayoutAmount : item.baseAmount,
                  item.currency,
                ),
              },
              ...(commissionEnabled && item.adminNetAmount > 0
                ? [{ label: "Platform Amount", value: formatMoney(item.adminNetAmount, item.currency) }]
                : []),
            ]
          : session.userId === project.clientId
            ? [
                { label: "Charged", value: formatMoney(item.amount, item.currency) },
                {
                  label: "Milestone Amount",
                  value: formatMoney(item.baseAmount, item.currency),
                },
                ...(commissionEnabled && item.clientFeeAmount > 0
                  ? [{ label: "Client Service Fee", value: formatMoney(item.clientFeeAmount, item.currency) }]
                  : []),
              ]
            : [
                {
                  label: "Client Milestone Payment",
                  value: formatMoney(item.baseAmount, item.currency),
                },
                ...(commissionEnabled && item.commissionAmount > 0
                  ? [{ label: "Platform Commission", value: formatMoney(item.commissionAmount, item.currency) }]
                  : []),
                {
                  label: "Net Earnings",
                  value: formatMoney(
                    commissionEnabled ? item.professionalPayoutAmount : item.baseAmount,
                    item.currency,
                  ),
                },
              ];
      return {
        title: capitalizeWords(
          project.milestones.find((m) => m.id === item.milestoneId)?.title ?? "Milestone Payment",
        ),
        meta: formatDate(item.createdAt),
        details: [
          { label: "Status", value: formatStatus(item.status) },
          ...roleSpecificAmounts,
          { label: "Provider", value: formatStatus(item.provider) },
          {
            label: "Reference",
            value: item.razorpayPaymentId ?? item.providerReference ?? "Not recorded",
          },
          { label: "Captured", value: formatDate(item.capturedAt) },
        ],
        body: item.failureReason ? `Failure reason: ${capitalizeFirst(item.failureReason)}` : undefined,
      };
    }),
    transactions: transactions.map((item) => ({
      title: capitalizeFirst(item.description),
      meta: formatDate(item.createdAt),
      details: [
        { label: "Type", value: formatStatus(item.type) },
        { label: "Status", value: formatStatus(item.status) },
        { label: "Amount", value: formatMoney(item.amount, item.currency) },
        {
          label: "Milestone",
          value: item.milestoneId
            ? capitalizeWords(project.milestones.find((m) => m.id === item.milestoneId)?.title ?? "Linked Milestone")
            : "Not linked",
        },
      ],
    })),
    timeline: project.timelineEvents.map((item) => ({
      title: capitalizeFirst(item.title),
      meta: formatDate(item.createdAt),
      details: [
        { label: "Actor", value: formatStatus(item.actorRole) },
        { label: "Event", value: formatStatus(item.type) },
        { label: "Progress", value: item.progress != null ? `${item.progress}%` : "Not changed" },
        { label: "Stage", value: item.stage ? capitalizeWords(item.stage) : "Not changed" },
      ],
      body: item.description ? capitalizeFirst(item.description) : undefined,
      files: extractFileNames(item.attachmentJson),
    })),
    reviews,
    dispute: dispute
      ? {
          title: `${formatStatus(dispute.issueType)} Dispute`,
          meta: `Opened ${formatDate(dispute.createdAt)}`,
          details: [
            { label: "Status", value: formatStatus(dispute.status) },
            { label: "Priority", value: formatStatus(dispute.priority) },
            { label: "Reported By", value: formatStatus(dispute.reporterRole) },
            { label: "Last Updated", value: formatDate(dispute.updatedAt) },
          ],
          body: capitalizeFirst(dispute.message),
          files: extractFileNames(dispute.attachmentsJson),
        }
      : undefined,
    disputeMessages: disputeMessages.map((item) => ({
      title: `${formatStatus(item.senderRole)} Message`,
      meta: formatDate(item.createdAt),
      body: capitalizeFirst(item.message),
    })),
  };

  try {
    const buffer = await renderReportPdf(<ProjectArchiveDocument data={archive} />);
    return pdfResponse(buffer, formatProjectPdfFilename(archive.title, `project-${project.id}`));
  } catch (error) {
    console.error("project.archive_pdf.failed", { projectId: project.id, error });
    return NextResponse.json({ error: "Unable to generate the project PDF." }, { status: 500 });
  }
}
