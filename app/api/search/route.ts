import { NextRequest, NextResponse } from "next/server";
import type { Prisma, UserRole } from "@generated/prisma/client";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { encryptRouteToken } from "@/lib/secure-link";
import { isCommissionEnabled } from "@/lib/platform-settings";
import { capitalizeWords, capitalizeFirst } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPO_MAP: Record<string, string> = {
  paymnet: "payment",
  paymnt: "payment",
  payement: "payment",
  paymants: "payment",
  walet: "wallet",
  profesional: "professional",
  proffesional: "professional",
  mesage: "message",
  repot: "report",
  abut: "about",
  abowt: "about",
};

const STOP_WORDS = new Set(["in", "at", "near", "for", "of", "the", "and"]);
const PAYMENT_KEYWORDS = new Set([
  "payment",
  "payments",
  "pay",
  "wallet",
  "money",
  "earnings",
  "invoice",
  "invoices",
  "escrow",
  "deposit",
  "payout",
]);

function extractSearchTerms(normalizedQuery: string): string[] {
  const rawTokens = normalizedQuery
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const meaningful = rawTokens.filter((t) => !STOP_WORDS.has(t.toLowerCase()));
  const selected = meaningful.length > 0 ? meaningful : rawTokens;
  return Array.from(new Set(selected)).slice(0, 5);
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const rawQuery = url.searchParams.get("q")?.trim() ?? "";
  if (!rawQuery) {
    return NextResponse.json({
      query: "",
      normalizedQuery: "",
      jobs: [],
      professionals: [],
      payments: [],
    });
  }

  const normalizedQuery = rawQuery
    .split(/\s+/)
    .map((word) => TYPO_MAP[word.toLowerCase()] ?? word)
    .join(" ");
  const searchTerms = extractSearchTerms(normalizedQuery);

  // Optional user session to scope client jobs and fetch user-specific transactions
  let userId: number | null = null;
  let userRole: UserRole | null = null;
  const token = request.cookies.get(sessionCookie)?.value;
  if (token) {
    try {
      const session = await verifySession(token);
      userId = session.userId;
      userRole = session.role;
    } catch {
      // Unauthenticated, continue public search
    }
  }

  const isPaymentSearch = normalizedQuery
    .toLowerCase()
    .split(/\s+/)
    .some((word) => PAYMENT_KEYWORDS.has(word));

  const startOfTodayUtc = new Date();
  startOfTodayUtc.setUTCHours(0, 0, 0, 0);

  const jobTermClauses: Prisma.ClientJobWhereInput[] = searchTerms.map((term) => ({
    OR: [
      { title: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } },
      { category: { contains: term, mode: "insensitive" } },
      { locationLabel: { contains: term, mode: "insensitive" } },
      { locationDistrict: { contains: term, mode: "insensitive" } },
      { locationState: { contains: term, mode: "insensitive" } },
    ],
  }));

  // 1. Search Jobs (public open marketplace jobs + logged-in client's own non-cancelled jobs)
  const jobsPromise = (async () => {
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
    const hiddenIds = [
      ...new Set([
        ...runningProjects.map((r) => r.jobId),
        ...acceptedRequests.map((r) => r.jobId),
        ...pendingDirectHires.map((r) => r.jobId),
      ]),
    ];

    const publicMarketplaceFilter: Prisma.ClientJobWhereInput = {
      status: "OPEN",
      user: { isActive: true, deleteUser: 0 },
      ...(hiddenIds.length > 0 ? { id: { notIn: hiddenIds } } : {}),
      AND: [
        { OR: [{ jobDate: null }, { jobDate: { lte: new Date() } }] },
        { OR: [{ deadline: null }, { deadline: { gte: startOfTodayUtc } }] },
      ],
    };

    const visibilityScope: Prisma.ClientJobWhereInput =
      userId && userRole === "CLIENT"
        ? {
            OR: [
              publicMarketplaceFilter,
              {
                userId,
                status: { in: ["OPEN", "CLOSED"] },
              },
            ],
          }
        : publicMarketplaceFilter;

    return db.clientJob.findMany({
      where: {
        AND: [visibilityScope, ...jobTermClauses],
      },
      select: {
        id: true,
        title: true,
        category: true,
        workMode: true,
        locationLabel: true,
        locationDistrict: true,
        locationState: true,
        budgetMin: true,
        budgetMax: true,
        hourlyRate: true,
        timingType: true,
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    });
  })();

  // 2. Search Professionals (active only, support multi-word terms across name, skills, category, services, bio, and city)
  const proTermClauses: Prisma.UserWhereInput[] = searchTerms.map((term) => ({
    OR: [
      { firstName: { contains: term, mode: "insensitive" } },
      { lastName: { contains: term, mode: "insensitive" } },
      { professionalCategory: { contains: term, mode: "insensitive" } },
      { professionalCity: { contains: term, mode: "insensitive" } },
      { professionalDistrict: { contains: term, mode: "insensitive" } },
      { professionalState: { contains: term, mode: "insensitive" } },
      { professionalSkillsJson: { contains: term, mode: "insensitive" } },
      { bio: { contains: term, mode: "insensitive" } },
      {
        services: {
          some: {
            isActive: true,
            category: { name: { contains: term, mode: "insensitive" } },
          },
        },
      },
    ],
  }));

  const professionalsPromise = db.user.findMany({
    where: {
      role: "PROFESSIONAL",
      isActive: true,
      deleteUser: 0,
      AND: proTermClauses,
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      avatarUrl: true,
      isVerified: true,
      professionalCategory: true,
      professionalCity: true,
      averageRating: true,
      reviewCount: true,
      hourlyRate: true,
    },
    orderBy: [{ isVerified: "desc" }, { averageRating: "desc" }, { reviewCount: "desc" }],
    take: 6,
  });

  // 3. Search Payments / Transactions (Rule 6: hide commission rows unless commission is enabled)
  const paymentsPromise = (async () => {
    if (!userId) return [];
    try {
      const commissionVisible = await isCommissionEnabled().catch(() => false);
      const commissionExclusion = commissionVisible
        ? {}
        : { type: { not: "PLATFORM_COMMISSION" } };

      if (isPaymentSearch) {
        const transactions = await db.walletTransaction.findMany({
          where: { wallet: { userId }, ...commissionExclusion },
          orderBy: { createdAt: "desc" },
          take: 4,
          select: {
            id: true,
            amount: true,
            status: true,
            description: true,
            type: true,
            createdAt: true,
          },
        });
        return transactions.map((t) => ({
          id: t.id,
          amount: t.amount,
          status: capitalizeWords(t.status),
          description: capitalizeFirst(t.description || "Wallet transaction"),
          type: t.type,
          createdAt: t.createdAt.toISOString(),
        }));
      }

      const transactions = await db.walletTransaction.findMany({
        where: {
          wallet: { userId },
          ...commissionExclusion,
          OR: [
            { description: { contains: normalizedQuery, mode: "insensitive" } },
            { status: { contains: normalizedQuery, mode: "insensitive" } },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 4,
        select: {
          id: true,
          amount: true,
          status: true,
          description: true,
          type: true,
          createdAt: true,
        },
      });
      return transactions.map((t) => ({
        id: t.id,
        amount: t.amount,
        status: capitalizeWords(t.status),
        description: capitalizeFirst(t.description || "Wallet transaction"),
        type: t.type,
        createdAt: t.createdAt.toISOString(),
      }));
    } catch {
      return [];
    }
  })();

  const [jobs, professionals, payments] = await Promise.all([
    jobsPromise.catch(() => []),
    professionalsPromise.catch(() => []),
    paymentsPromise.catch(() => []),
  ]);

  return NextResponse.json({
    query: rawQuery,
    normalizedQuery,
    jobs: jobs.map((j) => ({
      ...j,
      jobToken: encryptRouteToken("job", j.id),
      title: capitalizeFirst(j.title || "Job Posting"),
      category: capitalizeWords(j.category || "General"),
      locationLabel:
        j.workMode === "REMOTE"
          ? "Remote"
          : j.locationLabel
            ? capitalizeWords(j.locationLabel)
            : j.locationDistrict || j.locationState
              ? capitalizeWords([j.locationDistrict, j.locationState].filter(Boolean).join(", "))
              : "Location flexible",
    })),
    professionals: professionals.map((p) => ({
      id: p.id,
      profileToken: encryptRouteToken("pro", p.id),
      name: capitalizeWords(`${p.firstName} ${p.lastName}`.trim() || "Professional"),
      title: capitalizeWords(
        p.professionalCategory || (p.isVerified ? "Verified Professional" : "Professional"),
      ),
      category: capitalizeWords(p.professionalCategory || "Services"),
      city: p.professionalCity ? capitalizeWords(p.professionalCity) : "Remote",
      avatar: p.avatarUrl,
      verified: p.isVerified,
      rating: p.averageRating,
      reviews: p.reviewCount,
      hourlyRate: p.hourlyRate,
    })),
    payments,
  });
}
