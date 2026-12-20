"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Globe,
  IndianRupee,
  MousePointerClick,
  Radio,
  RefreshCw,
  Send,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useRealtimeRefresh } from "@/lib/use-realtime-refresh";
import type { Ga4DateRange, Ga4ReportBundle } from "@/lib/ga4-data";

type AnalyticsApiResponse = {
  ok: boolean;
  range: Ga4DateRange;
  measurementId: string | null;
  propertyId: string | null;
  dataApiConfigured: boolean;
  gaError: string | null;
  ga4: Ga4ReportBundle | null;
  internalFunnel: {
    clientSignups: number;
    professionalSignups: number;
    totalSignups: number;
    jobsPosted: number;
    proposalsSubmitted: number;
    walletTopupsCount: number;
    walletTopupsVolumeInr: number;
  };
};

const RANGE_OPTIONS: Array<{ id: Ga4DateRange; label: string }> = [
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 Days" },
  { id: "30d", label: "Last 30 Days" },
  { id: "90d", label: "Last 90 Days" },
];

function formatDuration(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds <= 0) return "0s";
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

const AUTO_SYNC_INTERVAL_MS = 30_000;

export default function AdminAnalyticsPage() {
  const [range, setRange] = useState<Ga4DateRange>("30d");
  const [data, setData] = useState<AnalyticsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoSync, setAutoSync] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const loadAnalytics = useCallback(
    async (selectedRange: Ga4DateRange, mode: "initial" | "manual" | "silent" = "initial") => {
      if (mode === "silent" && inFlightRef.current) return;
      inFlightRef.current = true;

      try {
        if (mode === "manual") setRefreshing(true);
        else if (mode === "initial") setLoading(true);
        if (mode !== "silent") setError(null);

        const res = await fetch(`/api/v1/admin/analytics?range=${selectedRange}`, {
          cache: "no-store",
        });
        const json = (await res.json().catch(() => null)) as
          | (AnalyticsApiResponse & { error?: string })
          | null;

        if (!res.ok || !json?.ok) {
          throw new Error(json?.error || "Unable to load website analytics.");
        }
        setData(json);
        setLastUpdatedAt(new Date());
        setError(null);
      } catch (err) {
        if (mode !== "silent") {
          setError(err instanceof Error ? err.message : "Failed to load analytics.");
        }
      } finally {
        inFlightRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadAnalytics(range, "initial");
  }, [range, loadAnalytics]);

  // Instant Socket.IO refresh via AdminRealtime whenever platform signups, jobs, proposals, or payments arrive
  useRealtimeRefresh(
    [
      "servio:admin-overview-update",
      "servio:admin-operations-update",
      "servio:admin-users-update",
      "servio:job-posted",
      "servio:notification",
    ],
    () => {
      if (autoSync) {
        void loadAnalytics(range, "silent");
      }
    },
  );

  // Automatic 30s background sync for live GA4 visitor metrics + refresh on tab focus
  useEffect(() => {
    if (!autoSync) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadAnalytics(range, "silent");
      }
    }, AUTO_SYNC_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void loadAnalytics(range, "silent");
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [autoSync, range, loadAnalytics]);

  const maxDailyViews = useMemo(() => {
    if (!data?.ga4?.dailyTrend.length) return 1;
    return Math.max(1, ...data.ga4.dailyTrend.map((d) => d.screenPageViews));
  }, [data]);

  const totalSourceSessions = useMemo(() => {
    if (!data?.ga4?.trafficSources.length) return 1;
    return Math.max(
      1,
      data.ga4.trafficSources.reduce((acc, s) => acc + s.sessions, 0),
    );
  }, [data]);

  const gaConsoleUrl = data?.propertyId
    ? `https://analytics.google.com/analytics/web/#/p${data.propertyId}/reports/intelligenthome`
    : "https://analytics.google.com";

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-200/70">
                <TrendingUp className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                  Website Traffic &amp; Google Analytics
                </h1>
                <p className="text-xs sm:text-sm text-slate-500">
                  Track visitors, traffic sources, top pages, and platform conversions.
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {data?.measurementId ? (
                <Badge
                  variant="outline"
                  className="border-emerald-200 bg-emerald-50 text-emerald-700 font-mono text-xs"
                >
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                  GA4 Tag Active: {data.measurementId}
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-amber-200 bg-amber-50 text-amber-800 text-xs"
                >
                  <AlertCircle className="mr-1.5 h-3.5 w-3.5" />
                  Measurement ID Not Set
                </Badge>
              )}

              {data?.propertyId && (
                <Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-700 font-mono text-xs">
                  Property ID: {data.propertyId}
                </Badge>
              )}

              {data?.dataApiConfigured ? (
                <Badge
                  variant="outline"
                  className="border-blue-200 bg-blue-50 text-blue-700 text-xs"
                >
                  Data API Connected
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-slate-200 bg-slate-100 text-slate-600 text-xs"
                >
                  Data API Setup Pending
                </Badge>
              )}

              <button
                type="button"
                onClick={() => setAutoSync((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors cursor-pointer ${
                  autoSync
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
                title="Toggle automatic Socket.IO + 30s live updates"
              >
                <Radio className="h-3.5 w-3.5" />
                <span>{autoSync ? "Auto-Sync Live" : "Auto-Sync Paused"}</span>
                {lastUpdatedAt && (
                  <span className="text-[11px] opacity-80">
                    •{" "}
                    {lastUpdatedAt.toLocaleTimeString("en-IN", {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    range === opt.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadAnalytics(range, "manual")}
              disabled={refreshing}
              className="h-9 text-xs font-semibold"
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>

            <Button asChild size="sm" className="h-9 text-xs font-semibold">
              <a href={gaConsoleUrl} target="_blank" rel="noopener noreferrer">
                Open GA4 Console
                <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
              </a>
            </Button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Setup Guide Banner when Data API isn't connected yet or errored */}
      {(!data?.dataApiConfigured || data?.gaError) && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-amber-950">
                <BarChart3 className="h-5 w-5 text-amber-700 shrink-0" />
                <h2 className="text-base font-bold">
                  {data?.gaError
                    ? "Google Analytics Data API Error"
                    : "Connect Google Analytics Data API to View Live Visitor Charts Here"}
                </h2>
              </div>
              {data?.gaError ? (
                <p className="text-sm font-medium text-red-700">{data.gaError}</p>
              ) : (
                <p className="text-sm text-amber-900 leading-relaxed max-w-3xl">
                  Your GA4 tracking tag (<strong>{data?.measurementId || "G-ENSVHV6E7C"}</strong>) is
                  already collecting visitor data. To pull live visitor counts, traffic sources, and
                  top pages directly inside this Admin page:
                </p>
              )}
              <ol className="list-decimal pl-5 text-xs sm:text-sm text-amber-900 space-y-1.5 pt-1">
                <li>
                  In Google Cloud Console, enable <strong>Google Analytics Data API</strong> and
                  create a <strong>Service Account</strong> JSON key.
                </li>
                <li>
                  In Google Analytics (<strong>Admin → Property access management</strong> for
                  Property <code>{data?.propertyId || "570868026"}</code>), add that Service Account
                  email with <strong>Viewer</strong> permission.
                </li>
                <li>
                  Add <code>GA4_PROPERTY_ID</code>, <code>GA4_CLIENT_EMAIL</code>, and{" "}
                  <code>GA4_PRIVATE_KEY</code> in <code>.env</code> and restart your server.
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* Live GA4 Traffic Section */}
      {data?.ga4 && (
        <>
          {/* Realtime Strip + KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
                <span>Live (30 min)</span>
                <Activity className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-950">
                {data.ga4.realtime.activeUsersLast30Min.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-[11px] text-emerald-700 truncate">
                {data.ga4.realtime.topCountries.length > 0
                  ? data.ga4.realtime.topCountries
                      .map((c) => `${c.country} (${c.activeUsers})`)
                      .join(", ")
                  : "Active visitors right now"}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Active Visitors</span>
                <Users className="h-4 w-4 text-blue-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {data.ga4.overview.activeUsers.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {data.ga4.overview.newUsers.toLocaleString("en-IN")} new users
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Sessions</span>
                <MousePointerClick className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {data.ga4.overview.sessions.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Total site visits</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Page Views</span>
                <Eye className="h-4 w-4 text-sky-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {data.ga4.overview.screenPageViews.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Screens viewed</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Avg. Visit Time</span>
                <Clock className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {formatDuration(data.ga4.overview.averageSessionDurationSeconds)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Session duration</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Engagement Rate</span>
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {data.ga4.overview.engagementRatePercent}%
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Engaged sessions</p>
            </div>
          </div>

          {/* Daily Traffic Trend */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Daily Visitors &amp; Views</h2>
                <p className="text-xs text-slate-500">
                  Pageviews and active visitors across the selected date range
                </p>
              </div>
            </div>
            {data.ga4.dailyTrend.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No daily GA4 traffic recorded for this range yet.
              </p>
            ) : (
              <div className="flex items-end gap-1.5 overflow-x-auto pt-4 pb-2 min-h-[180px]">
                {data.ga4.dailyTrend.map((point) => {
                  const pct = Math.max(6, Math.round((point.screenPageViews / maxDailyViews) * 100));
                  return (
                    <div
                      key={point.date}
                      className="flex min-w-[26px] flex-1 flex-col items-center gap-1.5 group"
                      title={`${point.label}: ${point.screenPageViews} views, ${point.activeUsers} visitors`}
                    >
                      <span className="text-[10px] font-semibold tabular-nums text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity">
                        {point.screenPageViews}
                      </span>
                      <div className="flex h-32 w-full items-end justify-center">
                        <div
                          className="w-full max-w-[28px] rounded-t-md bg-blue-600/85 group-hover:bg-blue-700 transition-all"
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-slate-500 whitespace-nowrap">
                        {point.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sources + Top Pages */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Where Visitors Come From */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
              <div className="flex items-center gap-2 mb-4">
                <Globe className="h-4 w-4 text-blue-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Where Visitors Come From
                  </h2>
                  <p className="text-xs text-slate-500">
                    Top traffic sources and mediums (a single session may appear in more than one row)
                  </p>
                </div>
              </div>

              {data.ga4.trafficSources.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No traffic source data recorded yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.ga4.trafficSources.map((item) => {
                    const share = Math.round((item.sessions / totalSourceSessions) * 100);
                    return (
                      <div key={`${item.source}-${item.medium}`} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 truncate">
                            {item.source} <span className="text-slate-400">/ {item.medium}</span>
                          </span>
                          <span className="font-mono text-slate-600 tabular-nums shrink-0">
                            {item.sessions.toLocaleString("en-IN")} sessions ({share}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-blue-600"
                            style={{ width: `${Math.max(3, share)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Top Pages */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
              <div className="flex items-center gap-2 mb-4">
                <Eye className="h-4 w-4 text-indigo-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">Top Visited Pages</h2>
                  <p className="text-xs text-slate-500">Most viewed pages on Klick-Pro</p>
                </div>
              </div>

              {data.ga4.topPages.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No pageview data recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="pb-2 font-semibold">Page Path</th>
                        <th className="pb-2 text-right font-semibold">Views</th>
                        <th className="pb-2 text-right font-semibold">Visitors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.ga4.topPages.map((page) => (
                        <tr key={page.pagePath} className="hover:bg-slate-50/70">
                          <td className="py-2.5 font-mono text-slate-800 truncate max-w-[240px]">
                            {page.pagePath}
                          </td>
                          <td className="py-2.5 text-right font-semibold tabular-nums text-slate-900">
                            {page.screenPageViews.toLocaleString("en-IN")}
                          </td>
                          <td className="py-2.5 text-right tabular-nums text-slate-600">
                            {page.activeUsers.toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Always-Live Marketplace Conversion Funnel from PostgreSQL */}
      {data?.internalFunnel && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
          <div className="mb-4">
            <h2 className="text-base font-bold text-slate-900">
              Platform Conversion Funnel (Live Database)
            </h2>
            <p className="text-xs text-slate-500">
              Real marketplace actions completed during the selected time window
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>New Sign-ups</span>
                <UserPlus className="h-4 w-4 text-blue-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {data.internalFunnel.totalSignups.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {data.internalFunnel.clientSignups} Clients ·{" "}
                {data.internalFunnel.professionalSignups} Professionals
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Jobs Posted</span>
                <Briefcase className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {data.internalFunnel.jobsPosted.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Published client jobs</p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Proposals Submitted</span>
                <Send className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {data.internalFunnel.proposalsSubmitted.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Professional bids &amp; quotes</p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Wallet Top-Ups</span>
                <IndianRupee className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                ₹{data.internalFunnel.walletTopupsVolumeInr.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {data.internalFunnel.walletTopupsCount} completed top-ups
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
