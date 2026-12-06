import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { encryptRouteToken } from "@/lib/secure-link";
import { isCommissionEnabled } from "@/lib/platform-settings";
import { capitalizeWords, capitalizeFirst } from "@/lib/utils";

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

  // Optional user session to fetch user-specific payments/transactions
  let userId: number | null = null;
  const token = request.cookies.get(sessionCookie)?.value;
  if (token) {
    try {
      const session = await verifySession(token);
      userId = session.userId;
    } catch {
      // Unauthenticated, continue public search
    }
  }

  const isPaymentSearch = [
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
  ].includes(normalizedQuery.toLowerCase());

  const startOfTodayUtc = new Date();
  startOfTodayUtc.setUTCHours(0, 0, 0, 0);

  // 1. Search Jobs (exclude private direct-hire pending, accepted/active projects, inactive accounts, and expired jobs)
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
    return db.clientJob.findMany({
      where: {
        status: "OPEN",
        user: { isActive: true },
        ...(hiddenIds.length > 0 ? { id: { notIn: hiddenIds } } : {}),
        AND: [
          { OR: [{ jobDate: null }, { jobDate: { lte: new Date() } }] },
          { OR: [{ deadline: null }, { deadline: { gte: startOfTodayUtc } }] },
          {
            OR: [
              { title: { contains: normalizedQuery, mode: "insensitive" } },
              { description: { contains: normalizedQuery, mode: "insensitive" } },
              { category: { contains: normalizedQuery, mode: "insensitive" } },
              { locationLabel: { contains: normalizedQuery, mode: "insensitive" } },
              { locationDistrict: { contains: normalizedQuery, mode: "insensitive" } },
              { locationState: { contains: normalizedQuery, mode: "insensitive" } },
            ],
          },
        ],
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

  // 2. Search Professionals (active only, support multi-word full names)
  const queryParts = normalizedQuery.split(/\s+/).filter(Boolean);
  const professionalsPromise = db.user.findMany({
    where: {
      role: "PROFESSIONAL",
      isActive: true,
      OR: [
        { firstName: { contains: normalizedQuery, mode: "insensitive" } },
        { lastName: { contains: normalizedQuery, mode: "insensitive" } },
        ...(queryParts.length >= 2
          ? [
              {
                AND: queryParts.map((part) => ({
                  OR: [
                    { firstName: { contains: part, mode: "insensitive" as const } },
                    { lastName: { contains: part, mode: "insensitive" as const } },
                  ],
                })),
              },
            ]
          : []),
        { professionalCategory: { contains: normalizedQuery, mode: "insensitive" } },
        { professionalCity: { contains: normalizedQuery, mode: "insensitive" } },
        { professionalDistrict: { contains: normalizedQuery, mode: "insensitive" } },
        { professionalState: { contains: normalizedQuery, mode: "insensitive" } },
        { professionalSkillsJson: { contains: normalizedQuery, mode: "insensitive" } },
      ],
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
