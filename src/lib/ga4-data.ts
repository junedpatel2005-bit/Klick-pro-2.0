import "server-only";
import { SignJWT, importPKCS8 } from "jose";

export type Ga4DateRange = "today" | "7d" | "30d" | "90d";

export type Ga4Overview = {
  activeUsers: number;
  newUsers: number;
  sessions: number;
  screenPageViews: number;
  averageSessionDurationSeconds: number;
  engagementRatePercent: number;
};

export type Ga4DailyPoint = {
  date: string;
  label: string;
  activeUsers: number;
  sessions: number;
  screenPageViews: number;
};

export type Ga4TrafficSource = {
  source: string;
  medium: string;
  sessions: number;
  activeUsers: number;
  screenPageViews: number;
};

export type Ga4TopPage = {
  pagePath: string;
  screenPageViews: number;
  activeUsers: number;
};

export type Ga4RealtimeSummary = {
  activeUsersLast30Min: number;
  topCountries: Array<{ country: string; activeUsers: number }>;
};

export type Ga4ReportBundle = {
  overview: Ga4Overview;
  dailyTrend: Ga4DailyPoint[];
  trafficSources: Ga4TrafficSource[];
  topPages: Ga4TopPage[];
  realtime: Ga4RealtimeSummary;
};

type CachedToken = {
  accessToken: string;
  expiresAtMs: number;
};

const globalForGa4 = globalThis as typeof globalThis & {
  __klickProGa4Token?: CachedToken;
};

const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GA4_READONLY_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const GA4_TIMEOUT_MS = 10_000;

export function getGa4Config() {
  const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || null;
  const propertyId = process.env.GA4_PROPERTY_ID?.trim() || null;
  const clientEmail = process.env.GA4_CLIENT_EMAIL?.trim() || null;
  const rawKey = process.env.GA4_PRIVATE_KEY?.trim() || null;
  const privateKey = rawKey ? rawKey.replace(/\\n/g, "\n") : null;

  const isDataApiConfigured = Boolean(
    propertyId && /^\d+$/.test(propertyId) && clientEmail && privateKey,
  );

  return {
    measurementId,
    propertyId,
    clientEmail,
    privateKey,
    isDataApiConfigured,
  };
}

async function getGoogleAccessToken(clientEmail: string, privateKeyPem: string): Promise<string> {
  const cached = globalForGa4.__klickProGa4Token;
  if (cached && cached.expiresAtMs > Date.now() + 60_000) {
    return cached.accessToken;
  }

  const key = await importPKCS8(privateKeyPem, "RS256");
  const nowSec = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: GA4_READONLY_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(clientEmail)
    .setSubject(clientEmail)
    .setAudience(GOOGLE_OAUTH_TOKEN_URL)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + 3600)
    .sign(key);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GA4_TIMEOUT_MS);

  try {
    const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      signal: controller.signal,
    });

    const json = (await res.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
      error?: string;
    } | null;

    if (!res.ok || !json?.access_token) {
      throw new Error(
        json?.error_description || json?.error || `Google OAuth token failed (${res.status})`,
      );
    }

    const expiresInMs = Math.max(300, Number(json.expires_in ?? 3600)) * 1000;
    globalForGa4.__klickProGa4Token = {
      accessToken: json.access_token,
      expiresAtMs: Date.now() + expiresInMs - 60_000,
    };
    return json.access_token;
  } finally {
    clearTimeout(timer);
  }
}

type Ga4ApiRow = {
  dimensionValues?: Array<{ value?: string }>;
  metricValues?: Array<{ value?: string }>;
};

type Ga4ApiResponse = {
  rows?: Ga4ApiRow[];
  error?: { message?: string; code?: number };
};

async function callGa4Endpoint(
  endpointUrl: string,
  accessToken: string,
  body: Record<string, unknown>,
): Promise<Ga4ApiResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GA4_TIMEOUT_MS);

  try {
    const res = await fetch(endpointUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const json = (await res.json().catch(() => null)) as Ga4ApiResponse | null;
    if (!res.ok) {
      throw new Error(json?.error?.message || `GA4 Data API HTTP ${res.status}`);
    }
    return json ?? {};
  } finally {
    clearTimeout(timer);
  }
}

function toNum(val: string | undefined): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function formatGaDateLabel(rawYyyymmdd: string): string {
  if (!/^\d{8}$/.test(rawYyyymmdd)) return rawYyyymmdd;
  const year = Number(rawYyyymmdd.slice(0, 4));
  const month = Number(rawYyyymmdd.slice(4, 6)) - 1;
  const day = Number(rawYyyymmdd.slice(6, 8));
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(
    new Date(year, month, day),
  );
}

function gaStartDate(range: Ga4DateRange): string {
  switch (range) {
    case "today":
      return "today";
    case "7d":
      return "7daysAgo";
    case "90d":
      return "90daysAgo";
    case "30d":
    default:
      return "30daysAgo";
  }
}

export async function fetchGa4Reports(range: Ga4DateRange): Promise<Ga4ReportBundle> {
  const cfg = getGa4Config();
  if (!cfg.isDataApiConfigured || !cfg.propertyId || !cfg.clientEmail || !cfg.privateKey) {
    throw new Error("GA4 Data API credentials are not configured.");
  }

  const accessToken = await getGoogleAccessToken(cfg.clientEmail, cfg.privateKey);
  const base = `https://analyticsdata.googleapis.com/v1beta/properties/${cfg.propertyId}`;
  const startDate = gaStartDate(range);

  const [overviewRes, dailyRes, sourcesRes, pagesRes, realtimeUsersRes, realtimeCountryRes] =
    await Promise.all([
      callGa4Endpoint(`${base}:runReport`, accessToken, {
        dateRanges: [{ startDate, endDate: "today" }],
        metrics: [
          { name: "activeUsers" },
          { name: "newUsers" },
          { name: "sessions" },
          { name: "screenPageViews" },
          { name: "averageSessionDuration" },
          { name: "engagementRate" },
        ],
      }),
      callGa4Endpoint(`${base}:runReport`, accessToken, {
        dateRanges: [{ startDate, endDate: "today" }],
        dimensions: [{ name: "date" }],
        metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "screenPageViews" }],
        orderBys: [{ dimension: { dimensionName: "date" }, desc: false }],
        limit: 90,
      }),
      callGa4Endpoint(`${base}:runReport`, accessToken, {
        dateRanges: [{ startDate, endDate: "today" }],
        dimensions: [{ name: "sessionSource" }, { name: "sessionMedium" }],
        metrics: [{ name: "sessions" }, { name: "activeUsers" }, { name: "screenPageViews" }],
        orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        limit: 10,
      }),
      callGa4Endpoint(`${base}:runReport`, accessToken, {
        dateRanges: [{ startDate, endDate: "today" }],
        dimensions: [{ name: "pagePath" }],
        metrics: [{ name: "screenPageViews" }, { name: "activeUsers" }],
        orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
        limit: 10,
      }),
      callGa4Endpoint(`${base}:runRealtimeReport`, accessToken, {
        metrics: [{ name: "activeUsers" }],
      }).catch(() => ({ rows: [] }) as Ga4ApiResponse),
      callGa4Endpoint(`${base}:runRealtimeReport`, accessToken, {
        dimensions: [{ name: "country" }],
        metrics: [{ name: "activeUsers" }],
        orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
        limit: 5,
      }).catch(() => ({ rows: [] }) as Ga4ApiResponse),
    ]);

  const ovMetrics = overviewRes.rows?.[0]?.metricValues ?? [];
  const overview: Ga4Overview = {
    activeUsers: Math.round(toNum(ovMetrics[0]?.value)),
    newUsers: Math.round(toNum(ovMetrics[1]?.value)),
    sessions: Math.round(toNum(ovMetrics[2]?.value)),
    screenPageViews: Math.round(toNum(ovMetrics[3]?.value)),
    averageSessionDurationSeconds: Math.round(toNum(ovMetrics[4]?.value)),
    engagementRatePercent: Math.round(toNum(ovMetrics[5]?.value) * 1000) / 10,
  };

  const dailyTrend: Ga4DailyPoint[] = (dailyRes.rows ?? []).map((row) => {
    const rawDate = row.dimensionValues?.[0]?.value ?? "";
    return {
      date: rawDate,
      label: formatGaDateLabel(rawDate),
      activeUsers: Math.round(toNum(row.metricValues?.[0]?.value)),
      sessions: Math.round(toNum(row.metricValues?.[1]?.value)),
      screenPageViews: Math.round(toNum(row.metricValues?.[2]?.value)),
    };
  });

  const trafficSources: Ga4TrafficSource[] = (sourcesRes.rows ?? []).map((row) => ({
    source: row.dimensionValues?.[0]?.value || "(direct)",
    medium: row.dimensionValues?.[1]?.value || "(none)",
    sessions: Math.round(toNum(row.metricValues?.[0]?.value)),
    activeUsers: Math.round(toNum(row.metricValues?.[1]?.value)),
    screenPageViews: Math.round(toNum(row.metricValues?.[2]?.value)),
  }));

  const topPages: Ga4TopPage[] = (pagesRes.rows ?? []).map((row) => ({
    pagePath: row.dimensionValues?.[0]?.value || "/",
    screenPageViews: Math.round(toNum(row.metricValues?.[0]?.value)),
    activeUsers: Math.round(toNum(row.metricValues?.[1]?.value)),
  }));

  const realtimeActive = Math.round(
    toNum(realtimeUsersRes.rows?.[0]?.metricValues?.[0]?.value),
  );
  const topCountries = (realtimeCountryRes.rows ?? []).map((row) => ({
    country: row.dimensionValues?.[0]?.value || "Unknown",
    activeUsers: Math.round(toNum(row.metricValues?.[0]?.value)),
  }));

  return {
    overview,
    dailyTrend,
    trafficSources,
    topPages,
    realtime: {
      activeUsersLast30Min: realtimeActive,
      topCountries,
    },
  };
}
