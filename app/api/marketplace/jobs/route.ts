import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { approximateAddress } from "@/lib/geo";
import { encryptRouteToken } from "@/lib/secure-link";
import { capitalizeFirst, capitalizeWords } from "@/lib/utils";
import type { Prisma } from "@generated/prisma/client";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const query = url.searchParams.get("q")?.trim() || url.searchParams.get("query")?.trim() || "";
    const category = url.searchParams.get("category")?.trim() || "";
    const workMode = url.searchParams.get("workMode")?.trim() || "";
    const state = url.searchParams.get("state")?.trim() || "";
    const city = url.searchParams.get("city")?.trim() || url.searchParams.get("location")?.trim() || "";
    const verified = url.searchParams.get("verified") === "true";
    const maxBudgetRaw = url.searchParams.get("maxBudget");
    const maxBudget = maxBudgetRaw ? Number(maxBudgetRaw) : null;
    const sort = url.searchParams.get("sort")?.trim() || "newest";
    const rawLimit = Number(url.searchParams.get("limit") ?? 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 100;

    const startOfTodayUtc = new Date();
    startOfTodayUtc.setUTCHours(0, 0, 0, 0);

    const [runningProjects, acceptedRequests, pendingDirectHires] = await Promise.all([
      db.projectTracking.findMany({
        where: { status: { notIn: ["COMPLETED", "CLOSED", "CANCELLED"] } },
        select: { jobId: true },
      }),
      db.projectRequest.findMany({
        where: { status: "ACCEPTED" },
        select: { jobId: true },
      }),
      db.projectRequest.findMany({
        where: { origin: "CLIENT_HIRE", status: "PENDING" },
        select: { jobId: true },
      }),
    ]);

    const hiddenJobIds = new Set([
      ...runningProjects.map((p) => p.jobId),
      ...acceptedRequests.map((req) => req.jobId),
      ...pendingDirectHires.map((req) => req.jobId),
    ]);

    const andClauses: Prisma.ClientJobWhereInput[] = [
      { OR: [{ jobDate: null }, { jobDate: { lte: new Date() } }] },
      { OR: [{ deadline: null }, { deadline: { gte: startOfTodayUtc } }] },
    ];

    if (query) {
      andClauses.push({
        OR: [
          { title: { contains: query, mode: "insensitive" } },
          { description: { contains: query, mode: "insensitive" } },
          { category: { contains: query, mode: "insensitive" } },
          { locationLabel: { contains: query, mode: "insensitive" } },
          { locationDistrict: { contains: query, mode: "insensitive" } },
          { locationState: { contains: query, mode: "insensitive" } },
        ],
      });
    }
    if (category) {
      andClauses.push({ category: { equals: category, mode: "insensitive" } });
    }
    if (workMode === "ON_SITE" || workMode === "REMOTE" || workMode === "BOTH") {
      andClauses.push({ workMode });
    }
    if (state) {
      andClauses.push({ locationState: { equals: state, mode: "insensitive" } });
    }
    if (city) {
      andClauses.push({
        OR: [
          { locationDistrict: { contains: city, mode: "insensitive" } },
          { locationLabel: { contains: city, mode: "insensitive" } },
          { locationAddress: { contains: city, mode: "insensitive" } },
        ],
      });
    }
    if (verified) {
      andClauses.push({ user: { isVerified: true } });
    }
    if (maxBudget !== null && Number.isFinite(maxBudget) && maxBudget > 0) {
      andClauses.push({
        OR: [
          { budgetMin: { lte: maxBudget } },
          { hourlyRate: { lte: maxBudget } },
        ],
      });
    }

    const orderBy: Prisma.ClientJobOrderByWithRelationInput[] =
      sort === "budget-asc"
        ? [{ budgetMin: "asc" }, { createdAt: "desc" }]
        : sort === "budget-desc"
          ? [{ budgetMax: "desc" }, { createdAt: "desc" }]
          : [{ createdAt: "desc" }];

    const jobs = await db.clientJob.findMany({
      where: {
        status: "OPEN",
        user: { isActive: true, deleteUser: 0 },
        ...(hiddenJobIds.size > 0 ? { id: { notIn: [...hiddenJobIds] } } : {}),
        AND: andClauses,
      },
      orderBy,
      take: limit,
      select: {
        id: true,
        title: true,
        description: true,
        category: true,
        workMode: true,
        urgency: true,
        locationLabel: true,
        locationAddress: true,
        locationState: true,
        locationDistrict: true,
        budgetMin: true,
        budgetMax: true,
        hourlyRate: true,
        totalJobHours: true,
        timingType: true,
        createdAt: true,
        user: { select: { firstName: true, isVerified: true } },
      },
    });

    return NextResponse.json(
      jobs
        .filter((job) => Boolean(job.title && job.description && job.category))
        .map((job) => ({
          id: job.id,
          jobToken: encryptRouteToken("job", job.id),
          title: job.title ? capitalizeWords(job.title) : "Client Job",
          description: job.description ? capitalizeFirst(job.description) : "",
          category: job.category ? capitalizeWords(job.category) : "General",
          workMode: job.workMode,
          urgency: job.urgency,
          locationLabel: job.locationLabel ? capitalizeWords(job.locationLabel) : null,
          locationAddress: job.locationAddress ? capitalizeWords(approximateAddress(job.locationAddress)) : null,
          locationState: job.locationState ? capitalizeWords(job.locationState) : null,
          locationDistrict: job.locationDistrict ? capitalizeWords(job.locationDistrict) : null,
          budgetMin: job.budgetMin,
          budgetMax: job.budgetMax,
          hourlyRate: job.hourlyRate,
          totalJobHours: job.totalJobHours,
          timingType: job.timingType,
          clientName: job.user.firstName ? capitalizeWords(job.user.firstName) : "Client",
          clientVerified: job.user.isVerified,
          createdAt: job.createdAt.toISOString(),
        })),
    );
  } catch (error) {
    console.error("Failed to fetch marketplace jobs:", error);
    return NextResponse.json({ error: "Failed to load marketplace jobs." }, { status: 500 });
  }
}
