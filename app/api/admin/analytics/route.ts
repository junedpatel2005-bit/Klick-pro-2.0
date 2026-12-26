import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/admin-auth";
import { fetchGa4Reports, getGa4Config, type Ga4DateRange } from "@/lib/ga4-data";

export const runtime = "nodejs";

function parseRange(raw: string | null): Ga4DateRange {
  if (raw === "today" || raw === "7d" || raw === "30d" || raw === "90d") {
    return raw;
  }
  return "30d";
}

function rangeStartDate(range: Ga4DateRange): Date {
  const now = new Date();
  if (range === "today") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  }
  const days = range === "7d" ? 7 : range === "90d" ? 90 : 30;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const range = parseRange(searchParams.get("range"));
  const since = rangeStartDate(range);
  const cfg = getGa4Config();

  const [clientSignups, professionalSignups, jobsPosted, proposalsSubmitted, topupAgg] =
    await Promise.all([
      db.user.count({
        where: { role: "CLIENT", deleteUser: 0, createdAt: { gte: since } },
      }),
      db.user.count({
        where: { role: "PROFESSIONAL", deleteUser: 0, createdAt: { gte: since } },
      }),
      db.clientJob.count({
        where: { status: { not: "DRAFT" }, user: { deleteUser: 0 }, createdAt: { gte: since } },
      }),
      db.projectRequest.count({
        where: {
          client: { deleteUser: 0 },
          professional: { deleteUser: 0 },
          createdAt: { gte: since },
        },
      }),
      db.walletTransaction.aggregate({
        where: {
          type: "WALLET_TOP_UP",
          status: "COMPLETED",
          wallet: { user: { deleteUser: 0 } },
          createdAt: { gte: since },
        },
        _count: true,
        _sum: { amount: true },
      }),
    ]);

  let ga4 = null;
  let gaError: string | null = null;
  if (cfg.isDataApiConfigured) {
    try {
      ga4 = await fetchGa4Reports(range);
    } catch (error) {
      gaError = error instanceof Error ? error.message : "Failed to fetch Google Analytics data.";
    }
  }

  return NextResponse.json({
    ok: true,
    range,
    measurementId: cfg.measurementId,
    propertyId: cfg.propertyId,
    dataApiConfigured: cfg.isDataApiConfigured,
    gaError,
    ga4,
    internalFunnel: {
      clientSignups,
      professionalSignups,
      totalSignups: clientSignups + professionalSignups,
      jobsPosted,
      proposalsSubmitted,
      walletTopupsCount: topupAgg._count,
      walletTopupsVolumeInr: topupAgg._sum.amount ?? 0,
    },
  });
}
