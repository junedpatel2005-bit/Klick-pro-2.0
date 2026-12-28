import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { encryptRouteToken } from "@/lib/secure-link";
import { capitalizeWords } from "@/lib/utils";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let userId: number;
  let role: string;
  try {
    ({ userId, role } = await verifySession(token));
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    if (role !== "CLIENT")
      return NextResponse.json({ error: "Client access required" }, { status: 403 });
    const [user, jobs, proposals, hireRequests, notifications, spent, runningProjects, wallet] =
      await Promise.all([
        db.user.findUniqueOrThrow({
          where: { id: userId },
          select: {
            firstName: true,
            lastName: true,
            avatarUrl: true,
            averageRating: true,
            phoneVerifiedAt: true,
            address: true,
            clientProfiles: { select: { address: true } },
          },
        }),
        db.clientJob.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            title: true,
            category: true,
            status: true,
            budgetMin: true,
            budgetMax: true,
            deadline: true,
            createdAt: true,
            _count: { select: { favoriteJobs: true } },
          },
        }),
        db.projectRequest.findMany({
          where: { clientId: userId, origin: "PROFESSIONAL_PROPOSAL" },
          orderBy: { createdAt: "desc" },
          take: 4,
        }),
        db.projectRequest.findMany({
          where: { clientId: userId, origin: "CLIENT_HIRE" },
          orderBy: { createdAt: "desc" },
          take: 4,
        }),
        db.userNotification.findMany({
          where: {
            userId,
            clearedAt: null,
            type: {
              notIn: ["NEW_ACCOUNT", "VERIFICATION_REVIEWED", "ADMIN_ALERT"],
            },
          },
          orderBy: { createdAt: "desc" },
          take: 25,
        }),
        db.payment.aggregate({
          where: {
            clientId: userId,
            status: { in: ["FUNDED", "COMPLETED"] },
            createdAt: { gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) },
          },
          _sum: { amount: true },
        }),
        db.projectTracking.findMany({
          where: { clientId: userId },
          select: { jobId: true, status: true },
        }),
        db.wallet.findUnique({
          where: { userId },
          select: { balance: true },
        }),
      ]);
    const runningJobIds = new Set(
      runningProjects
        .filter((project) => project.status !== "COMPLETED" && project.status !== "CLOSED" && project.status !== "CANCELLED")
        .map((project) => project.jobId),
    );
    const completedJobIds = new Set(
      runningProjects
        .filter((project) => project.status === "COMPLETED")
        .map((project) => project.jobId),
    );
    const startOfTodayUtc = new Date();
    startOfTodayUtc.setUTCHours(0, 0, 0, 0);
    const professionalIds = [
      ...new Set([...proposals, ...hireRequests].map((item) => item.professionalId)),
    ];
    const professionals = await db.user.findMany({
      where: { id: { in: professionalIds } },
      select: { id: true, firstName: true, lastName: true },
    });
    const professionalNames = new Map(
      professionals.map((professional) => [
        professional.id,
        capitalizeWords(`${professional.firstName} ${professional.lastName}`.trim()),
      ]),
    );
    const jobsWithStatus = jobs.map((job) => {
      const isExpired =
        job.status === "OPEN" &&
        !runningJobIds.has(job.id) &&
        job.deadline != null &&
        new Date(job.deadline) < startOfTodayUtc;
      return {
        ...job,
        jobToken: encryptRouteToken("job", job.id),
        status: runningJobIds.has(job.id)
          ? "RUNNING"
          : completedJobIds.has(job.id)
            ? "COMPLETED"
            : isExpired
              ? "EXPIRED"
              : job.status,
      };
    });
    return NextResponse.json({
      user: {
        firstName: user.firstName,
        lastName: user.lastName,
        avatarUrl: user.avatarUrl,
        averageRating: user.averageRating,
        phoneVerifiedAt: user.phoneVerifiedAt,
        hasClientProfile: Boolean(
          user.clientProfiles?.address?.trim() || user.address?.trim(),
        ),
      },
      walletBalance: wallet?.balance ?? 0,
      jobs: jobsWithStatus.slice(0, 4),
      projectSummary: {
        total: jobsWithStatus.length,
        open: jobsWithStatus.filter((job) => job.status === "OPEN").length,
        running: jobsWithStatus.filter((job) => job.status === "RUNNING").length,
        drafts: jobsWithStatus.filter((job) => job.status === "DRAFT").length,
      },
      proposals: proposals.map((proposal) => ({
        ...proposal,
        jobToken: encryptRouteToken("job", proposal.jobId),
        professionalName: professionalNames.get(proposal.professionalId) ?? "Professional",
      })),
      hireRequests: hireRequests.map((hireRequest) => ({
        ...hireRequest,
        jobToken: encryptRouteToken("job", hireRequest.jobId),
        professionalName: professionalNames.get(hireRequest.professionalId) ?? "Professional",
      })),
      notifications,
      spent: spent._sum.amount ?? 0,
    });
  } catch {
    return NextResponse.json({ error: "Unable to load dashboard." }, { status: 500 });
  }
}
