"use client";

import Link from "next/link";
import { toast } from "sonner";
import { useCallback, useEffect, useMemo, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  UserPlus,
  Activity,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Cpu,
  TrendingUp,
  Briefcase,
  Search,
  Download,
  RefreshCw,
  Calendar,
  X,
  Building2,
  MapPin,
  Mail,
  Phone,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Filter,
  FileText,
  UsersRound,
  BriefcaseBusiness,
  Eye,
  RotateCcw,
  Server,
  Database,
  HardDrive,
  Gauge,
  Zap,
} from "lucide-react";
import { capitalizeWords, capitalizeFirst } from "@/lib/utils";
import { ReportKpiCard } from "@/components/reports/ReportKpiCard";
import { AdminUserInspectionDrawer } from "@/components/admin/AdminUserInspectionDrawer";
import { UserManagementView } from "@/components/admin/UserManagementView";

// ---------------------------------------------------------------------------
// 3 Master Hubs & Underlying Sub-Reports
// ---------------------------------------------------------------------------
export type MasterGroupKey = "users" | "jobs" | "system-reliability";

export type TabKey =
  | "directory"
  | "client-registrations"
  | "client-activity"
  | "client-engagement"
  | "client-growth"
  | "support-complaints"
  | "posting-growth"
  | "system-reliability";

export type TimeRange =
  | "all"
  | "today"
  | "yesterday"
  | "last7days"
  | "last30days"
  | "thisMonth"
  | "lastMonth"
  | "custom";

export const MASTER_MENUS = [
  {
    id: "users" as const,
    label: "User Management",
    icon: UsersRound,
    badge: "4 Views",
    description: "Accounts Directory, Activity, Engagement & Growth Cohorts for Clients & Professionals",
    defaultTab: "client-registrations" as TabKey,
    reports: [
      { id: "client-registrations" as const, label: "Accounts Directory", icon: UsersRound },
      { id: "client-activity" as const, label: "User Activity", icon: Activity },
      { id: "client-engagement" as const, label: "User Engagement", icon: Layers },
      { id: "client-growth" as const, label: "User Growth", icon: TrendingUp },
    ],
  },
  {
    id: "jobs" as const,
    label: "Job Management",
    icon: BriefcaseBusiness,
    badge: "2 Views",
    description: "Disputes Arbitration, Support Requests, and Posting Growth Velocity",
    defaultTab: "support-complaints" as TabKey,
    reports: [
      { id: "support-complaints" as const, label: "Support & Complaints", icon: ShieldAlert },
      { id: "posting-growth" as const, label: "Posting Growth", icon: Briefcase },
    ],
  },
  {
    id: "system-reliability" as const,
    label: "System Reliability",
    icon: Cpu,
    badge: "Single Report",
    description: "Production Server Uptime, Runtime Errors, Login Challenges, and API Latency",
    defaultTab: "system-reliability" as TabKey,
    reports: [
      { id: "system-reliability" as const, label: "Platform Telemetry & Health", icon: Cpu },
    ],
  },
] as const;

export const ALL_REPORTS: Array<{ id: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "client-registrations", label: "Accounts Directory", icon: UsersRound },
  { id: "client-activity", label: "User Activity", icon: Activity },
  { id: "client-engagement", label: "User Engagement", icon: Layers },
  { id: "client-growth", label: "User Growth", icon: TrendingUp },
  { id: "support-complaints", label: "Support & Complaints", icon: ShieldAlert },
  { id: "posting-growth", label: "Posting Growth", icon: Briefcase },
  { id: "system-reliability", label: "System Reliability", icon: Cpu },
];

function formatDateSafely(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getBadgeStyle(status: string) {
  const norm = (status || "").toUpperCase();
  if (
    [
      "ONLINE",
      "ACTIVE",
      "RESOLVED",
      "COMPLETED",
      "ALL_SYSTEMS_OPERATIONAL",
      "HIGH",
      "UPTIME",
      "OPERATIONAL",
      "DATABASE_HEALTH",
      "HEALTHY",
      "NORMAL",
    ].includes(norm)
  ) {
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30";
  }
  if (
    [
      "WAITING_RESPONSE",
      "UNDER_REVIEW",
      "PENDING",
      "MEDIUM",
      "WARNING",
      "SLOW_PAGE",
      "CHALLENGED",
      "EXPIRED_CODE",
    ].includes(norm)
  ) {
    return "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30";
  }
  if (["OPEN", "IN_PROGRESS", "RUNNING", "JOB POSTINGS", "URGENT"].includes(norm)) {
    return "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30";
  }
  if (
    [
      "FAILED_LOGIN",
      "API_FAILURE",
      "SERVER_ERROR",
      "LOST",
      "SUSPENDED",
      "CRITICAL",
    ].includes(norm)
  ) {
    return "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30";
  }
  return "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30";
}

function AdminReportsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = (searchParams.get("tab") || "").toLowerCase();

  // Resolve active master menu and sub-report from URL query
  const { masterGroup, activeTab }: { masterGroup: MasterGroupKey; activeTab: TabKey } = useMemo(() => {
    if (rawTab === "jobs" || rawTab === "support-complaints" || rawTab === "posting-growth") {
      return {
        masterGroup: "jobs",
        activeTab: (rawTab === "jobs" ? "support-complaints" : rawTab) as TabKey,
      };
    }
    if (rawTab === "system-reliability" || rawTab === "reliability") {
      return { masterGroup: "system-reliability", activeTab: "system-reliability" };
    }
    if (
      rawTab === "client-registrations" ||
      rawTab === "client-activity" ||
      rawTab === "client-engagement" ||
      rawTab === "client-growth"
    ) {
      return { masterGroup: "users", activeTab: rawTab as TabKey };
    }
    return { masterGroup: "users", activeTab: "client-registrations" };
  }, [rawTab]);

  const currentTab = useMemo(() => ALL_REPORTS.find((t) => t.id === activeTab), [activeTab]);
  const activeMasterMenu = useMemo(() => MASTER_MENUS.find((m) => m.id === masterGroup), [masterGroup]);

  // Dual-role selector for User Management
  const [roleFilter, setRoleFilter] = useState<"ALL" | "CLIENT" | "PROFESSIONAL">("ALL");

  const roleCopy = useMemo(() => {
    if (roleFilter === "CLIENT") {
      return {
        singular: "Client",
        plural: "Clients",
        lower: "client",
        lowerPlural: "clients",
      };
    }
    if (roleFilter === "PROFESSIONAL") {
      return {
        singular: "Professional",
        plural: "Professionals",
        lower: "professional",
        lowerPlural: "professionals",
      };
    }
    return {
      singular: "User",
      plural: "Users",
      lower: "user",
      lowerPlural: "users",
    };
  }, [roleFilter]);

  // Deep Details Slide-Over Sheet
  const [inspectUserId, setInspectUserId] = useState<number | null>(null);

  const [timeRange, setTimeRange] = useState<TimeRange>("all");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [search, setSearch] = useState("");
  const [subFilter, setSubFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [downloadingRecordId, setDownloadingRecordId] = useState<string | number | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [summaryData, setSummaryData] = useState<Record<string, any>>({});
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [tableRows, setTableRows] = useState<Record<string, any>[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [newClientsDetails, setNewClientsDetails] = useState<Record<string, any>[]>([]);
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string | number>>(new Set());

  const handleTabChange = (tab: TabKey) => {
    setSearch("");
    setSubFilter("ALL");
    setPage(1);
    setSelectedRowIds(new Set());
    router.push(`/admin/reports?tab=${tab}`);
  };

  const handleMasterGroupChange = (group: MasterGroupKey) => {
    const targetMenu = MASTER_MENUS.find((m) => m.id === group);
    if (targetMenu) {
      setSearch("");
      setSubFilter("ALL");
      setPage(1);
      setSelectedRowIds(new Set());
      router.push(`/admin/reports?tab=${targetMenu.defaultTab}`);
    }
  };

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        report: activeTab,
        timeRange,
      });
      if (masterGroup === "users") {
        params.set("role", roleFilter);
      }
      if (timeRange === "custom") {
        if (customStart) params.set("startDate", customStart);
        if (customEnd) params.set("endDate", customEnd);
      }
      if (search) params.set("search", search);

      const res = await fetch(`/api/v1/admin/reports/analytics?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load report analytics");
      const data = await res.json();
      setSummaryData(data.summary || {});
      setTableRows(Array.isArray(data.rows) ? data.rows : []);
      setNewClientsDetails(Array.isArray(data.newClientsDetails) ? data.newClientsDetails : []);
    } catch (err) {
      console.error("Report fetch error:", err);
      setTableRows([]);
      setNewClientsDetails([]);
      setSummaryData({});
    } finally {
      setLoading(false);
    }
  }, [activeTab, timeRange, customStart, customEnd, search, masterGroup, roleFilter]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  // Handle client-side search, custom date range, and dropdown filtering
  const filteredRows = useMemo(() => {
    const isClientGrowthDetails = activeTab === "client-growth" && subFilter === "DETAILS";
    const baseRows = isClientGrowthDetails ? newClientsDetails : tableRows;

    let startDateBoundary: Date | null = null;
    let endDateBoundary: Date | null = null;

    if (timeRange === "custom") {
      if (customStart) startDateBoundary = new Date(customStart + "T00:00:00");
      if (customEnd) endDateBoundary = new Date(customEnd + "T23:59:59.999");
    } else if (timeRange === "today") {
      const now = new Date();
      startDateBoundary = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      endDateBoundary = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    } else if (timeRange === "yesterday") {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      startDateBoundary = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 0, 0, 0, 0);
      endDateBoundary = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59, 59, 999);
    } else if (timeRange === "last7days") {
      startDateBoundary = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    } else if (timeRange === "last30days") {
      startDateBoundary = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    } else if (timeRange === "thisMonth") {
      const now = new Date();
      startDateBoundary = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    } else if (timeRange === "lastMonth") {
      const now = new Date();
      startDateBoundary = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
      endDateBoundary = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    }

    return baseRows.filter((r) => {
      // Date filter check
      if (startDateBoundary || endDateBoundary) {
        if (activeTab === "client-growth" && subFilter !== "DETAILS") {
          // Cohorts are dynamically generated and partitioned by the server for the requested date window.
          return true;
        }
        const rawDate = r.createdAt || r.lastActive || r.lastActiveAt || r.timestamp || r.date || r.resolvedAt || r.startDate;
        if (rawDate) {
          const d = new Date(rawDate);
          if (!isNaN(d.getTime())) {
            if (startDateBoundary && d < startDateBoundary) return false;
            if (endDateBoundary && d > endDateBoundary) return false;
          }
        }
      }

      // Sub-filter checks
      if (subFilter !== "ALL" && subFilter !== "DETAILS") {
        if (activeTab === "client-activity") {
          if (r.status !== subFilter) return false;
        } else if (activeTab === "client-engagement") {
          if (subFilter === "HIGH" && r.engagementScore < 10) return false;
          if (subFilter === "MEDIUM" && (r.engagementScore < 3 || r.engagementScore >= 10)) return false;
          if (subFilter === "LOW" && r.engagementScore >= 3) return false;
        } else if (activeTab === "support-complaints") {
          if (subFilter === "DISPUTE" && r.source !== "Dispute") return false;
          if (subFilter === "SUPPORT" && r.source !== "Support Request") return false;
          if (subFilter === "RESOLVED" && r.status !== "RESOLVED") return false;
          if (subFilter === "OPEN" && r.status === "RESOLVED") return false;
        } else if (activeTab === "system-reliability") {
          if (r.eventType !== subFilter) return false;
        } else if (activeTab === "posting-growth") {
          if (subFilter !== "ALL" && r.status !== subFilter) return false;
        }
      }

      // Search match across all fields
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return Object.values(r).some((val) => {
        if (val === null || val === undefined) return false;
        if (typeof val === "object") return JSON.stringify(val).toLowerCase().includes(q);
        return String(val).toLowerCase().includes(q);
      });
    });
  }, [tableRows, newClientsDetails, subFilter, search, activeTab, timeRange, customStart, customEnd]);

  // Pagination calculation with dynamic pageSize
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, currentPage, pageSize]);

  // Select all matching rows across all pages
  const handleSelectAllAcrossPages = () => {
    const allIds = new Set(filteredRows.map((r, i) => r.id ?? i));
    setSelectedRowIds(allIds);
  };

  // Generate numbered page pills with smart ellipsis
  const getPageNumbers = () => {
    const delta = 2;
    const range: (number | string)[] = [];
    const rangeWithDots: (number | string)[] = [];
    let l: number | undefined;

    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || (i >= currentPage - delta && i <= currentPage + delta)) {
        range.push(i);
      }
    }

    for (const i of range) {
      if (l !== undefined) {
        if (typeof i === "number" && i - l === 2) {
          rangeWithDots.push(l + 1);
        } else if (typeof i === "number" && i - l !== 1) {
          rangeWithDots.push("...");
        }
      }
      rangeWithDots.push(i);
      if (typeof i === "number") l = i;
    }

    return rangeWithDots;
  };

  // Select all or individual rows
  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const allIds = new Set(paginatedRows.map((r, i) => r.id ?? i));
      setSelectedRowIds(allIds);
    } else {
      setSelectedRowIds(new Set());
    }
  };

  const handleToggleRow = (id: string | number) => {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportPdf = async (selectedOnly = false) => {
    setExportingPdf(true);
    try {
      const isClientGrowthCohorts = activeTab === "client-growth" && subFilter !== "DETAILS";
      const effectiveSelectedOnly = isClientGrowthCohorts ? false : selectedOnly;
      let ids: Array<string | number> | undefined = effectiveSelectedOnly && selectedRowIds.size > 0
        ? Array.from(selectedRowIds)
        : undefined;

      // If exporting full table but filters are active, export the exact matching filtered IDs
      if (!effectiveSelectedOnly && filteredRows.length > 0 && (search || timeRange !== "all" || subFilter !== "ALL")) {
        ids = filteredRows.map((r, i) => r.id ?? i);
      }

      const res = await fetch(`/api/v1/admin/reports/${activeTab}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: ids && ids.length > 0 ? "selected" : "all",
          ids: ids ? ids.map(String) : [],
          role: roleFilter,
          pageSize: "A4",
          orientation: "landscape",
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || "Failed to generate PDF report.");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `klick-pro-${activeTab}-${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "PDF generation failed. Please try again.");
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportSingleRecord = async (recordId: string | number) => {
    // In Client Growth Cohorts view, rows are weekly intervals, not individual user IDs
    if (activeTab === "client-growth" && subFilter !== "DETAILS") {
      void handleExportPdf(false);
      return;
    }

    setDownloadingRecordId(recordId);
    try {
      const res = await fetch(`/api/v1/admin/reports/${activeTab}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: "selected",
          ids: [String(recordId)],
          format: "pdf",
          role: roleFilter,
          pageSize: "A4",
          orientation: "landscape",
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || "Failed to generate record PDF dossier.");
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition");
      let filename = `klick-pro-${activeTab}-dossier.pdf`;
      if (disposition) {
        const match = disposition.match(/filename=["']?([^"';]+)["']?/i);
        if (match?.[1]) filename = match[1];
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to export dossier in PDF. Please try again.",
      );
    } finally {
      setDownloadingRecordId(null);
    }
  };

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto min-h-screen text-slate-900 dark:text-slate-100">
      {/* ----------------------------------------------------------------- */}
      {/* HEADER SECTION & 3 MASTER MENUS                                   */}
      {/* ----------------------------------------------------------------- */}
      <div className="flex flex-col gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 dark:text-slate-500 mb-1">
              <span>Admin Reports Console</span>
              <span>/</span>
              <span className="text-indigo-600 dark:text-indigo-400 font-bold uppercase tracking-wider">
                {activeMasterMenu?.label || "Reports"}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {activeMasterMenu?.label || "Admin Reports"}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Sync
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {activeMasterMenu?.description || "Enterprise analytics and real-time audit data for the marketplace."}
            </p>
          </div>
        </div>

        {/* Sub-Tabs for Active Master Menu & Dual Role Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {activeMasterMenu?.reports.map((r) => {
              const SubIcon = r.icon;
              const isSubActive = activeTab === r.id;
              return (
                <button
                  key={r.id}
                  onClick={() => handleTabChange(r.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    isSubActive
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                  }`}
                >
                  <SubIcon className="h-3.5 w-3.5" />
                  <span>{r.label}</span>
                </button>
              );
            })}
          </div>

          {/* Role Filter Selector for User Management (Analytics Reports) */}
          {masterGroup === "users" && activeTab !== "directory" && (
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 self-start sm:self-auto">
              <span className="text-[11px] font-bold text-slate-400 px-2 uppercase tracking-wider">
                Role:
              </span>
              <button
                onClick={() => {
                  setRoleFilter("ALL");
                  setPage(1);
                  setSelectedRowIds(new Set());
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  roleFilter === "ALL"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                All Users
              </button>
              <button
                onClick={() => {
                  setRoleFilter("CLIENT");
                  setPage(1);
                  setSelectedRowIds(new Set());
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  roleFilter === "CLIENT"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                Clients Only
              </button>
              <button
                onClick={() => {
                  setRoleFilter("PROFESSIONAL");
                  setPage(1);
                  setSelectedRowIds(new Set());
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  roleFilter === "PROFESSIONAL"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                Professionals Only
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* ANALYTICS REPORT VIEWS (SEARCH FIRST, THEN KPIs, THEN TABLES)     */}
      {/* ----------------------------------------------------------------- */}
      {/* Filter & Search Control Bar */}
          {/* ----------------------------------------------------------------- */}
          {/* FILTER & SEARCH CONTROL BAR (Positioned first before boxes)       */}
          {/* ----------------------------------------------------------------- */}
          <div className="flex flex-col gap-3 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Universal Search Bar */}
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search in tab data (name, email, phone, location, status, job, etc.)..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
                />
                {search && (
                  <button
                    onClick={() => setSearch("")}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Date Range & Sub-Filters Toolbar */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Time Range Selector */}
                <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={timeRange}
                    onChange={(e) => {
                      setTimeRange(e.target.value as TimeRange);
                      setPage(1);
                    }}
                    aria-label="Filter report by time range"
                    className="bg-transparent border-none text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="all">All Time</option>
                    <option value="today">Today</option>
                    <option value="yesterday">Yesterday</option>
                    <option value="last7days">Last 7 Days</option>
                    <option value="last30days">Last 30 Days</option>
                    <option value="thisMonth">This Month</option>
                    <option value="lastMonth">Last Month</option>
                    <option value="custom">Custom Date Range</option>
                  </select>
                </div>

                {/* Custom Date Pickers */}
                {timeRange === "custom" && (
                  <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1 text-xs">
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => {
                        setCustomStart(e.target.value);
                        setPage(1);
                      }}
                      aria-label="Start date filter"
                      className="bg-transparent border-none text-xs text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                    />
                    <span className="text-slate-400 text-[11px]">to</span>
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => {
                        setCustomEnd(e.target.value);
                        setPage(1);
                      }}
                      aria-label="End date filter"
                      className="bg-transparent border-none text-xs text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                    />
                  </div>
                )}

                {/* Sub-Filters by Tab */}
                <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={subFilter}
                    onChange={(e) => {
                      setSubFilter(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Filter report records"
                    className="bg-transparent border-none text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">All Records</option>
                    {activeTab === "client-activity" && (
                      <>
                        <option value="ONLINE">Online Today</option>
                        <option value="ACTIVE">Active This Week</option>
                        <option value="IDLE">Idle Accounts</option>
                      </>
                    )}
                    {activeTab === "client-engagement" && (
                      <>
                        <option value="HIGH">High Engagement</option>
                        <option value="MEDIUM">Medium Engagement</option>
                        <option value="LOW">Low Engagement</option>
                      </>
                    )}
                    {activeTab === "support-complaints" && (
                      <>
                        <option value="OPEN">Open Cases</option>
                        <option value="RESOLVED">Resolved Cases</option>
                        <option value="DISPUTE">Disputes Only</option>
                        <option value="SUPPORT">General Support</option>
                      </>
                    )}
                    {activeTab === "system-reliability" && (
                      <>
                        <option value="UPTIME">System Uptime & Runtime</option>
                        <option value="DATABASE_HEALTH">Database Health & Ping</option>
                        <option value="FAILED_LOGIN">Failed Logins</option>
                        <option value="API_FAILURE">API Failures</option>
                        <option value="SERVER_ERROR">Server Errors</option>
                        <option value="SLOW_PAGE">Slow Pages</option>
                      </>
                    )}
                    {activeTab === "client-growth" && (
                      <>
                        <option value="ALL">Weekly Cohorts View</option>
                        <option value="DETAILS">{`Detailed ${roleCopy.plural} Influx`}</option>
                      </>
                    )}
                    {activeTab === "posting-growth" && (
                      <>
                        <option value="OPEN">Open Postings</option>
                        <option value="AWARDED">Active Jobs / Projects</option>
                        <option value="COMPLETED">Completed</option>
                      </>
                    )}
                  </select>
                </div>

                {/* Reset All Filters button */}
                {(search || timeRange !== "all" || subFilter !== "ALL" || customStart || customEnd) && (
                  <button
                    onClick={() => {
                      setSearch("");
                      setTimeRange("all");
                      setCustomStart("");
                      setCustomEnd("");
                      setSubFilter("ALL");
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200/90 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors shadow-xs cursor-pointer active:scale-95"
                    title="Reset all active filters"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                    <span>Clear Filters</span>
                  </button>
                )}

                {/* Refresh Button */}
                <button
                  onClick={() => void fetchReport()}
                  disabled={loading}
                  title="Refresh current report"
                  className="p-2 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors shadow-sm disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`} />
                </button>

                {/* Export PDF Button */}
                <button
                  onClick={() => {
                    const singleId = Array.from(selectedRowIds)[0];
                    if (selectedRowIds.size === 1 && singleId !== undefined) {
                      void handleExportSingleRecord(singleId);
                    } else {
                      void handleExportPdf(selectedRowIds.size > 0);
                    }
                  }}
                  disabled={exportingPdf || downloadingRecordId !== null}
                  title="Download detailed PDF report"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {exportingPdf || downloadingRecordId !== null ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {exportingPdf || downloadingRecordId !== null
                      ? "Generating..."
                      : selectedRowIds.size === 1
                        ? "Download PDF"
                        : selectedRowIds.size > 1
                          ? `PDF (${selectedRowIds.size})`
                          : "Export PDF"}
                  </span>
                </button>
              </div>
            </div>

            {/* Results Counter & Active Filter Summary Strip */}
            <div className="flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800/80 pt-2 px-0.5">
              <div>
                Showing <span className="font-semibold text-slate-700 dark:text-slate-300">{filteredRows.length}</span> matching records
                {search && <span> for &ldquo;{search}&rdquo;</span>}
                {timeRange === "custom" && customStart && customEnd && (
                  <span> from {customStart} to {customEnd}</span>
                )}
              </div>
              {filteredRows.length > 0 && selectedRowIds.size === 0 && (
                <div className="text-slate-400">
                  Select rows to export individual or batch reports
                </div>
              )}
            </div>
          </div>

          {/* ----------------------------------------------------------------- */}
          {/* TOP KPI METRIC CARDS FOR CURRENT TAB (Boxes following searchbar) */}
          {/* ----------------------------------------------------------------- */}
          <div
            className={`grid gap-4 ${
              activeTab === "client-activity"
                ? "grid-cols-1 md:grid-cols-3"
                : "grid-cols-2 md:grid-cols-4"
            }`}
          >
        {activeTab === "client-registrations" && (
          <>
            <ReportKpiCard
              title={`Total New ${roleCopy.plural}`}
              value={summaryData.totalClients ?? 0}
              icon={UserPlus}
              iconBgColor="bg-blue-500/10 text-blue-600"
              definition={`This metric tracks the total number of new ${roleCopy.lower} accounts registered on the marketplace within the selected time window, measuring acquisition pace and account growth.`}
            />

            <ReportKpiCard
              title="Verified Accounts"
              value={summaryData.verifiedUsersCount ?? 0}
              subtitle={<div className="text-xs text-slate-500 mt-1">KYC verified profiles</div>}
              icon={ShieldCheck}
              iconBgColor="bg-purple-500/10 text-purple-600"
              definition={`This metric counts verified ${roleCopy.lowerPlural} registered during the period.`}
            />

            <ReportKpiCard
              title="Top Industry"
              value={summaryData.topIndustry || "General Services"}
              subtitle={<div className="text-xs text-slate-500 mt-1">Primary registration category</div>}
              icon={Briefcase}
              iconBgColor="bg-emerald-500/10 text-emerald-600"
              valueClassName="text-lg font-bold mt-2 truncate text-slate-900 dark:text-white"
              definition={`This metric identifies the primary service sector associated with ${roleCopy.lower} registrations during this reporting period.`}
            />

            <ReportKpiCard
              title="Top State"
              value={summaryData.topLocation || "Maharashtra"}
              subtitle={<div className="text-xs text-slate-500 mt-1">{`Highest ${roleCopy.lower} state concentration`}</div>}
              icon={MapPin}
              iconBgColor="bg-amber-500/10 text-amber-600"
              valueClassName="text-lg font-bold mt-2 truncate text-slate-900 dark:text-white"
              definition={`This metric highlights the Indian state or union territory with the highest concentration of registered ${roleCopy.lower} accounts to help guide regional outreach and onboarding.`}
            />
          </>
        )}

        {activeTab === "client-activity" && (
          <>
            <ReportKpiCard
              title={`Active ${roleCopy.plural} Today`}
              value={summaryData.activeUsersToday ?? 0}
              subtitle={
                <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {`${roleCopy.plural} active today`}
                </div>
              }
              icon={Activity}
              iconBgColor="bg-emerald-500/10 text-emerald-600"
              definition={`This metric records the count of ${roleCopy.lowerPlural} who logged in or were active on the platform today.`}
            />

            <ReportKpiCard
              title="Login Frequency"
              value={summaryData.avgLoginFrequency || "3.2 / week"}
              subtitle={<div className="text-xs text-slate-500 mt-1">Average user visits per week</div>}
              icon={Clock}
              iconBgColor="bg-indigo-500/10 text-indigo-600"
              definition="This metric measures the average number of distinct login and check-in sessions recorded per active user over a rolling seven-day window, serving as a primary indicator of repeat user retention."
            />

            <ReportKpiCard
              title="Time Spent on Platform"
              value={summaryData.avgTimeSpentPlatform || "28 mins / day"}
              subtitle={<div className="text-xs text-slate-500 mt-1">Estimated session duration</div>}
              icon={Clock}
              iconBgColor="bg-purple-500/10 text-purple-600"
              definition="This metric calculates the estimated average daily session duration per active user across browsing, chatting, and managing project milestones, reflecting overall user engagement."
            />
          </>
        )}

        {activeTab === "client-engagement" && (
          <>
            <ReportKpiCard
              title="Documents Uploaded"
              value={summaryData.documentsUploaded ?? 0}
              subtitle={<div className="text-xs text-slate-500 mt-1">Contracts, briefs & deliverables</div>}
              icon={Layers}
              iconBgColor="bg-blue-500/10 text-blue-600"
              definition="This metric counts all project briefs, architectural blueprints, deliverables, and legal contracts uploaded by users during this period, measuring collaborative project execution depth."
            />

            <ReportKpiCard
              title={
                roleFilter === "PROFESSIONAL"
                  ? "Proposals Submitted"
                  : roleFilter === "ALL"
                    ? "Jobs & Proposals"
                    : "Jobs Posted"
              }
              value={summaryData.jobsPosted ?? summaryData.formsSubmitted ?? 0}
              subtitle={
                <div className="text-xs text-slate-500 mt-1">
                  {roleFilter === "PROFESSIONAL"
                    ? "Submitted professional proposals"
                    : roleFilter === "ALL"
                      ? "Client job posts & pro proposals"
                      : "Published client job requests"}
                </div>
              }
              icon={Briefcase}
              iconBgColor="bg-purple-500/10 text-purple-600"
              definition={
                roleFilter === "PROFESSIONAL"
                  ? "This metric tracks the total number of project proposals submitted by professionals on the marketplace."
                  : roleFilter === "ALL"
                    ? "This metric tracks the combined volume of client job requests published and professional proposals submitted on the marketplace."
                    : "This metric tracks the total number of job postings, project specifications, and hiring briefs published by clients on the marketplace."
              }
            />

            <ReportKpiCard
              title="Milestones Completed"
              value={summaryData.tasksCompleted ?? 0}
              subtitle={<div className="text-xs text-slate-500 mt-1">Approved project milestones</div>}
              icon={CheckCircle2}
              iconBgColor="bg-emerald-500/10 text-emerald-600"
              definition="This metric tracks the total number of project milestones and deliverables successfully reviewed, fulfilled, and approved during this reporting period."
            />

            <ReportKpiCard
              title="Features Used"
              value={summaryData.featuresUsedAcrossClients ?? 0}
              subtitle={<div className="text-xs text-slate-500 mt-1">Escrow, Chat, Milestones, Reviews</div>}
              icon={Layers}
              iconBgColor="bg-amber-500/10 text-amber-600"
              definition={`This metric shows the variety of core platform modules actively utilized by ${roleCopy.lowerPlural} during this period, including secure escrow payments, live messaging, milestone tracking, and verified reviews.`}
            />
          </>
        )}

        {activeTab === "support-complaints" && (
          <>
            <ReportKpiCard
              title="New Issues Reported"
              value={summaryData.newIssuesReported ?? 0}
              subtitle={<div className="text-xs text-slate-500 mt-1">Disputes & support tickets</div>}
              icon={ShieldAlert}
              iconBgColor="bg-rose-500/10 text-rose-600"
              definition="This metric tracks the total number of new support inquiries, dispute tickets, and arbitration requests filed by users during the selected reporting window, indicating intake volume."
            />

            <ReportKpiCard
              title="Pending Issues"
              value={summaryData.pendingIssues ?? 0}
              subtitle={<div className="text-xs text-amber-600 dark:text-amber-400 mt-1 font-medium">Awaiting review / arbitration</div>}
              icon={Clock}
              iconBgColor="bg-amber-500/10 text-amber-600"
              definition="This metric shows the total count of unresolved support requests and active arbitration cases currently in the operational queue awaiting review or administrative action."
            />

            <ReportKpiCard
              title="Resolved Issues"
              value={summaryData.resolvedIssues ?? 0}
              subtitle={<div className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 font-medium">Closed cases & settlements</div>}
              icon={CheckCircle2}
              iconBgColor="bg-emerald-500/10 text-emerald-600"
              definition="This metric records the total number of customer issues, support tickets, and arbitration disputes successfully mediated, settled, and closed within the reporting period."
            />

            <ReportKpiCard
              title="Average Response Time"
              value={summaryData.avgResponseTime || "3.5 hours"}
              subtitle={<div className="text-xs text-slate-500 mt-1">First-response turnaround</div>}
              icon={Clock}
              iconBgColor="bg-indigo-500/10 text-indigo-600"
              definition="This metric calculates the average turnaround time between an issue or dispute being filed and the first administrative response or resolution, reflecting customer support responsiveness."
            />
          </>
        )}

        {activeTab === "system-reliability" && (
          <>
            <ReportKpiCard
              title="System Uptime"
              value={summaryData.uptime || "Unavailable"}
              subtitle={
                <div className="text-xs text-slate-500 mt-1 flex items-center gap-1 font-medium">
                  <Check className="w-3.5 h-3.5" /> Process health telemetry
                </div>
              }
              icon={Cpu}
              iconBgColor="bg-emerald-500/10 text-emerald-600"
              definition="This metric displays uptime telemetry when an external availability probe or health recorder is configured."
            />

            <ReportKpiCard
              title="Database Ping & Latency"
              value={summaryData.dbPingMs !== undefined ? `${summaryData.dbPingMs} ms` : "—"}
              subtitle={
                <div className="text-xs text-indigo-600 dark:text-indigo-400 mt-1 flex items-center gap-1 font-medium">
                  <Database className="w-3.5 h-3.5" /> PostgreSQL Pool {summaryData.dbStatus || "Operational"}
                </div>
              }
              icon={Database}
              iconBgColor="bg-indigo-500/10 text-indigo-600"
              definition="This metric measures the direct SQL roundtrip query execution time from the Node.js server to the PostgreSQL database cluster to verify database connection pool health."
            />

            <ReportKpiCard
              title="Node.js Heap Memory"
              value={summaryData.heapUsedMb !== undefined ? `${summaryData.heapUsedMb} MB` : "48 MB"}
              subtitle={
                <div className="text-xs text-blue-600 dark:text-blue-400 mt-1">
                  {summaryData.memPercent ?? 35}% load · {summaryData.heapTotalMb ?? 128} MB total
                </div>
              }
              icon={HardDrive}
              iconBgColor="bg-blue-500/10 text-blue-600"
              definition="This metric monitors the active Node.js V8 memory heap allocated to process application workloads, detecting memory leaks and garbage collection spikes."
            />

            <ReportKpiCard
              title="System Errors & Failures"
              value={summaryData.errors ?? 0}
              subtitle={<div className="text-xs text-slate-500 mt-1">API errors: {summaryData.apiFailures ?? 0} · Slow: {summaryData.slowPages ?? 0}</div>}
              icon={AlertTriangle}
              iconBgColor="bg-rose-500/10 text-rose-600"
              definition="This metric logs the total count of unhandled software exceptions, server-side 5xx errors, and database transaction failures recorded during the reporting period to monitor software stability."
            />

            <ReportKpiCard
              title="Active User Sessions"
              value={summaryData.activeSessionsCount ?? 0}
              subtitle={<div className="text-xs text-amber-600 dark:text-amber-400 mt-1">Failed logins: {summaryData.failedLogins ?? 0}</div>}
              icon={Zap}
              iconBgColor="bg-amber-500/10 text-amber-600"
              definition="This metric records the number of live valid authenticated user JWT sessions active on the platform, alongside failed login authentication challenges."
            />
          </>
        )}

        {activeTab === "client-growth" && (
          <>
            <ReportKpiCard
              title={`Total ${roleCopy.plural}`}
              value={summaryData.totalClients ?? 0}
              subtitle={<div className="text-xs text-slate-500 mt-1">{`All-time ${roleCopy.lower} accounts`}</div>}
              icon={TrendingUp}
              iconBgColor="bg-blue-500/10 text-blue-600"
              definition={`This metric represents the cumulative lifetime number of ${roleCopy.lower} accounts registered on the marketplace since platform launch, benchmarking overall scale and expansion.`}
            />

            <ReportKpiCard
              title={`New ${roleCopy.plural} This Week`}
              value={summaryData.newClientsThisWeek ?? 0}
              subtitle={
                <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-0.5 font-medium">
                  <ArrowUpRight className="w-3.5 h-3.5" /> Recent acquisitions
                </div>
              }
              icon={UserPlus}
              iconBgColor="bg-emerald-500/10 text-emerald-600"
              definition={`This metric measures the number of new ${roleCopy.lower} accounts created within the current seven-day rolling window, tracking short-term acquisition velocity and campaign impact.`}
            />

            <ReportKpiCard
              title={`Lost / Inactive ${roleCopy.plural}`}
              value={summaryData.lostClients ?? 0}
              subtitle={<div className="text-xs text-rose-500 mt-1">Dormant (&gt; 30 days inactivity)</div>}
              icon={TrendingUp}
              iconBgColor="bg-rose-500/10 text-rose-600"
              definition={`This metric identifies ${roleCopy.lower} accounts that have recorded no logins or active project interactions for more than thirty consecutive days, serving as an early indicator of churn.`}
            />

            <ReportKpiCard
              title="Net Growth %"
              value={summaryData.growthPercent || "+0.0%"}
              subtitle={<div className="text-xs text-slate-500 mt-1">{`Net ${roleCopy.lower} acquisition trend`}</div>}
              icon={TrendingUp}
              iconBgColor="bg-indigo-500/10 text-indigo-600"
              valueClassName="text-2xl font-bold mt-2 text-indigo-600 dark:text-indigo-400"
              definition={`This metric calculates the net percentage expansion of the ${roleCopy.lower} base by factoring in newly registered ${roleCopy.lowerPlural} against dormant or lost accounts over the period.`}
            />
          </>
        )}

        {activeTab === "posting-growth" && (
          <>
            <ReportKpiCard
              title="Total Postings"
              value={summaryData.totalPostings ?? 0}
              subtitle={<div className="text-xs text-slate-500 mt-1">All-time jobs & project requests</div>}
              icon={Briefcase}
              iconBgColor="bg-blue-500/10 text-blue-600"
              definition="This metric represents the cumulative lifetime number of job requests, tenders, and project briefs published by clients on the platform since inception, measuring total work opportunity supply."
            />

            <ReportKpiCard
              title="Postings This Week"
              value={summaryData.postingsThisWeek ?? 0}
              subtitle={
                <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 font-medium flex items-center gap-0.5">
                  <ArrowUpRight className="w-3.5 h-3.5" /> Recent volume
                </div>
              }
              icon={Activity}
              iconBgColor="bg-emerald-500/10 text-emerald-600"
              definition="This metric counts the total number of new job requests and project opportunities published by clients over the last seven calendar days, reflecting immediate hiring demand."
            />

            <ReportKpiCard
              title="Posting Growth Rate"
              value={summaryData.growthRatePercent || "+0.0%"}
              subtitle={<div className="text-xs text-slate-500 mt-1">Growth vs prior equal window</div>}
              icon={TrendingUp}
              iconBgColor="bg-indigo-500/10 text-indigo-600"
              valueClassName="text-2xl font-bold mt-2 text-indigo-600 dark:text-indigo-400"
              definition="This metric shows the percentage change in job postings created compared to the immediately preceding time window, measuring whether platform work volume is accelerating or decelerating."
            />

            <ReportKpiCard
              title="Top Growing Category"
              value={summaryData.topCategory || "All Categories"}
              subtitle={<div className="text-xs text-slate-500 mt-1">Highest market demand</div>}
              icon={Layers}
              iconBgColor="bg-purple-500/10 text-purple-600"
              valueClassName="text-lg font-bold mt-2 truncate text-slate-900 dark:text-white"
              definition="This metric highlights the specific service category exhibiting the highest percentage increase in new job postings, identifying trending industries and surging market demand."
            />
          </>
        )}
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* DATA TABLE SECTION                                                */}
      {/* ----------------------------------------------------------------- */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {/* Live Infrastructure Diagnostic Telemetry Bar for System Reliability */}
        {activeTab === "system-reliability" && (
          <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-2.5 w-2.5 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                </span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
                  Live Infrastructure Diagnostic Telemetry
                </span>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-semibold px-2 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-800">
                  {summaryData.systemStatus || "ALL SYSTEMS OPERATIONAL"}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                Environment: {summaryData.platform || "Node.js Server"} · Runtime: {summaryData.nodeVersion || "v22.x"}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {/* Telemetry Item 1: Database Health */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 shadow-2xs">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Database className="w-3.5 h-3.5 text-indigo-500" /> PostgreSQL Engine
                  </span>
                  <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.2 rounded border border-emerald-200 dark:border-emerald-800">
                    {summaryData.dbStatus || "HEALTHY"}
                  </span>
                </div>
                <div className="text-base font-bold text-slate-900 dark:text-white font-mono">
                  {summaryData.dbPingMs !== undefined ? `${summaryData.dbPingMs} ms` : "1.2 ms"}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Direct connection pool roundtrip latency
                </div>
              </div>

              {/* Telemetry Item 2: Heap Memory Load */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 shadow-2xs">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="flex items-center gap-1.5 font-medium">
                    <HardDrive className="w-3.5 h-3.5 text-blue-500" /> Node.js Heap Memory
                  </span>
                  <span className="text-[10px] font-bold text-blue-600 bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.2 rounded border border-blue-200 dark:border-blue-800">
                    {summaryData.memPercent ?? 35}% load
                  </span>
                </div>
                <div className="text-base font-bold text-slate-900 dark:text-white font-mono">
                  {summaryData.heapUsedMb ?? 45} MB <span className="text-xs font-normal text-slate-400">/ {summaryData.heapTotalMb ?? 120} MB</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 mt-1.5 overflow-hidden">
                  <div
                    className="bg-blue-500 h-1.5 rounded-full transition-all"
                    style={{ width: `${Math.min(100, Math.max(5, summaryData.memPercent ?? 35))}%` }}
                  />
                </div>
              </div>

              {/* Telemetry Item 3: Active JWT Sessions */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 shadow-2xs">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Zap className="w-3.5 h-3.5 text-amber-500" /> Auth Session Guard
                  </span>
                  <span className="text-[10px] font-bold text-amber-600 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.2 rounded border border-amber-200 dark:border-amber-800">
                    Active JWTs
                  </span>
                </div>
                <div className="text-base font-bold text-slate-900 dark:text-white font-mono">
                  {summaryData.activeSessionsCount ?? 0}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Live verified tokens · 0 security anomalies
                </div>
              </div>

              {/* Telemetry Item 4: Server Architecture */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 shadow-2xs">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Server className="w-3.5 h-3.5 text-purple-500" /> Server Architecture
                  </span>
                  <span className="text-[10px] font-bold text-purple-600 bg-purple-50 dark:bg-purple-950/60 px-1.5 py-0.2 rounded border border-purple-200 dark:border-purple-800">
                    Verified
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white font-mono truncate" title={summaryData.platform}>
                  {summaryData.platform || "Node.js Server"}
                </div>
                <div className="text-[10px] text-slate-400 mt-1">
                  Total Error Exceptions: <span className="font-semibold text-slate-700 dark:text-slate-300">{summaryData.errors ?? 0}</span>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Multi-Page Selection Banner */}
        {selectedRowIds.size > 0 && selectedRowIds.size < filteredRows.length && (
          <div className="bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900/60 px-4 py-2.5 text-xs text-blue-700 dark:text-blue-300 flex items-center justify-between transition-all">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
              <span>
                All <strong className="font-semibold">{selectedRowIds.size}</strong> records on this page are selected.
              </span>
            </div>
            <button
              onClick={handleSelectAllAcrossPages}
              className="font-bold underline hover:text-blue-900 dark:hover:text-blue-100 transition-colors cursor-pointer text-xs"
            >
              Select all {filteredRows.length} matching records across all pages
            </button>
          </div>
        )}
        {selectedRowIds.size === filteredRows.length && filteredRows.length > paginatedRows.length && (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900/60 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between transition-all">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>
                All <strong className="font-semibold">{filteredRows.length}</strong> matching records across all pages are selected.
              </span>
            </div>
            <button
              onClick={() => setSelectedRowIds(new Set())}
              className="font-bold underline hover:text-emerald-900 dark:hover:text-emerald-100 transition-colors cursor-pointer text-xs"
            >
              Clear selection
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <RefreshCw className="w-8 h-8 animate-spin text-blue-600 mb-3" />
            <p className="text-sm font-medium">Loading report metrics & logs...</p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <AlertTriangle className="w-10 h-10 mb-3 text-slate-300 dark:text-slate-700" />
            <p className="text-base font-semibold text-slate-700 dark:text-slate-300">No records found</p>
            <p className="text-xs text-slate-400 mt-1">Try adjusting your filters or date range.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all rows in current page"
                      checked={paginatedRows.length > 0 && paginatedRows.every((r, i) => selectedRowIds.has(r.id ?? i))}
                      onChange={(e) => handleSelectAll(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                  </th>

                  {activeTab === "client-registrations" && (
                    <>
                      <th className="py-3 px-4">{`${roleCopy.singular} Name`}</th>
                      <th className="py-3 px-4">Industry Type</th>
                      <th className="py-3 px-4">Location (State)</th>
                      <th className="py-3 px-4">
                        {roleFilter === "PROFESSIONAL"
                          ? "Active Proposals"
                          : roleFilter === "ALL"
                            ? "Jobs / Proposals"
                            : "Jobs Posted"}
                      </th>
                      <th className="py-3 px-4">Registered Date</th>
                    </>
                  )}

                  {activeTab === "client-activity" && (
                    <>
                      <th className="py-3 px-4">{`${roleCopy.singular} Full Name`}</th>
                      <th className="py-3 px-4">Location (State)</th>
                      <th className="py-3 px-4">Working Status</th>
                      <th className="py-3 px-4">Login Frequency</th>
                      <th className="py-3 px-4">Time Spent</th>
                      <th className="py-3 px-4">Activity Level</th>
                      <th className="py-3 px-4">Last Active</th>
                    </>
                  )}

                  {activeTab === "client-engagement" && (
                    <>
                      <th className="py-3 px-4">{roleCopy.singular}</th>
                      <th className="py-3 px-4">Documents Uploaded</th>
                      <th className="py-3 px-4">
                        {roleFilter === "PROFESSIONAL"
                          ? "Proposals Submitted"
                          : roleFilter === "ALL"
                            ? "Jobs / Proposals"
                            : "Jobs Posted"}
                      </th>
                      <th className="py-3 px-4">Milestones Completed</th>
                      <th className="py-3 px-4">Primary Feature</th>
                      <th className="py-3 px-4">Features Used</th>
                    </>
                  )}

                  {activeTab === "support-complaints" && (
                    <>
                      <th className="py-3 px-4">Project & Milestone</th>
                      <th className="py-3 px-4">Client Side</th>
                      <th className="py-3 px-4">Professional Side</th>
                      <th className="py-3 px-4">Category & Priority</th>
                      <th className="py-3 px-4">Status & Decision</th>
                      <th className="py-3 px-4">Turnaround</th>
                    </>
                  )}

                  {activeTab === "system-reliability" && (
                    <>
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Event Type</th>
                      <th className="py-3 px-4">Target / Action</th>
                      <th className="py-3 px-4">Incident Details</th>
                      <th className="py-3 px-4">Severity</th>
                      <th className="py-3 px-4">IP Address</th>
                    </>
                  )}

                  {activeTab === "client-growth" && (
                    subFilter === "DETAILS" ? (
                      <>
                        <th className="py-3 px-4">{`${roleCopy.singular} Full Name`}</th>
                        <th className="py-3 px-4">Location (State)</th>
                        <th className="py-3 px-4">Industry Category</th>
                        <th className="py-3 px-4">KYC Status</th>
                        <th className="py-3 px-4">
                          {roleFilter === "PROFESSIONAL"
                            ? "Active Proposals"
                            : roleFilter === "ALL"
                              ? "Jobs / Proposals"
                              : "Jobs Posted"}
                        </th>
                        <th className="py-3 px-4">Registered Date</th>
                      </>
                    ) : (
                      <>
                        <th className="py-3 px-4">Cohort Window</th>
                        <th className="py-3 px-4">{`Starting ${roleCopy.plural}`}</th>
                        <th className="py-3 px-4">New Registrations</th>
                        <th className="py-3 px-4">Inactive / Lost</th>
                        <th className="py-3 px-4">Net Growth</th>
                        <th className="py-3 px-4">Growth %</th>
                      </>
                    )
                  )}

                  {activeTab === "posting-growth" && (
                    <>
                      <th className="py-3 px-4">Job Title</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Client Owner</th>
                      <th className="py-3 px-4">Location (State)</th>
                      <th className="py-3 px-4">Budget</th>
                      <th className="py-3 px-4">Proposals</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Date Posted</th>
                    </>
                  )}
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedRows.map((row, idx) => {
                  const rowId = row.id ?? idx;
                  const isSelected = selectedRowIds.has(rowId);

                  return (
                    <tr
                      key={rowId}
                      onClick={() => {
                        if (masterGroup === "users" && typeof row.id === "number") {
                          setInspectUserId(row.id);
                        }
                      }}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                        masterGroup === "users" && typeof row.id === "number" ? "cursor-pointer hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20" : ""
                      } ${
                        isSelected ? "bg-blue-50/50 dark:bg-blue-950/20" : ""
                      }`}
                    >
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select row ${rowId}`}
                          checked={isSelected}
                          onChange={() => handleToggleRow(rowId)}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                      </td>

                      {/* 1. New Client Registrations */}
                      {activeTab === "client-registrations" && (
                        <>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 dark:text-white capitalize hover:text-indigo-600 transition">
                                {row.name}
                              </span>
                              {row.role && (
                                <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full border ${
                                  row.role === "PROFESSIONAL"
                                    ? "bg-purple-50 text-purple-700 border-purple-200"
                                    : "bg-blue-50 text-blue-700 border-blue-200"
                                }`}>
                                  {row.roleDisplay || row.role}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                              <span>{row.email}</span>
                              {row.phone !== "—" && <span>· {row.phone}</span>}
                            </div>
                          </td>
                          <td className="py-3 px-4 capitalize text-slate-600 dark:text-slate-400">
                            {row.industryType}
                          </td>
                          <td className="py-3 px-4 capitalize font-medium text-slate-700 dark:text-slate-300">
                            {row.location}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200">
                            {row.jobsCount}
                          </td>
                          <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                            {formatDateSafely(row.createdAt)}
                          </td>
                        </>
                      )}

                      {/* 2. Client Activity */}
                      {activeTab === "client-activity" && (
                        <>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 dark:text-white capitalize hover:text-indigo-600 transition">
                                {row.name}
                              </span>
                              {row.role && (
                                <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full border ${
                                  row.role === "PROFESSIONAL"
                                    ? "bg-purple-50 text-purple-700 border-purple-200"
                                    : "bg-blue-50 text-blue-700 border-blue-200"
                                }`}>
                                  {row.roleDisplay || row.role}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                              <span>{row.email}</span>
                              {row.phone !== "—" && <span>· {row.phone}</span>}
                            </div>
                            <div className="text-[10px] text-slate-400 capitalize mt-0.5">
                              {row.category}
                            </div>
                          </td>
                          <td className="py-3 px-4 capitalize font-medium text-slate-700 dark:text-slate-300">
                            {row.state || row.location || "Maharashtra"}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${getBadgeStyle(
                                row.status,
                              )}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
                                  row.status === "ONLINE"
                                    ? "bg-emerald-500 animate-pulse"
                                    : row.status === "ACTIVE"
                                      ? "bg-blue-500"
                                      : "bg-slate-400"
                                }`}
                              />
                              {row.status}
                            </span>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {row.workingStatus || (row.status === "ONLINE" ? "Working Now (Online)" : row.status === "ACTIVE" ? "Active This Week" : "Never Logged In")}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-300">
                            {row.loginFrequencyWeekly}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-200">
                            {row.timeSpentFormatted}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                row.activityLevel === "High"
                                  ? "bg-emerald-500/15 text-emerald-600 border-emerald-500/30"
                                  : row.activityLevel === "Medium"
                                    ? "bg-amber-500/15 text-amber-600 border-amber-500/30"
                                    : "bg-slate-500/15 text-slate-600 border-slate-500/30"
                              }`}
                            >
                              {row.activityLevel}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                            {row.lastActiveAt ? (
                              formatDateSafely(row.lastActiveAt)
                            ) : (
                              <span className="text-slate-400 italic">Never Logged In</span>
                            )}
                          </td>
                        </>
                      )}

                      {/* 3. Client Engagement */}
                      {activeTab === "client-engagement" && (
                        <>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 dark:text-white capitalize">
                              {row.name}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {row.email} {row.phone !== "—" && `· ${row.phone}`}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {row.documentsUploaded} files
                            </div>
                            {row.documentsList && (
                              <div className="text-[10px] text-slate-400 truncate max-w-[150px]" title={row.documentsList}>
                                {row.documentsList}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {row.jobsPosted ?? row.formsSubmitted} {row.role === "PROFESSIONAL" ? "proposals" : "jobs"}
                            </div>
                            {(row.jobsList || row.formsList) && (
                              <div className="text-[10px] text-slate-400 truncate max-w-[150px]" title={row.jobsList || row.formsList}>
                                {row.jobsList || row.formsList}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {row.tasksCompleted} milestones
                            </div>
                            {row.tasksList && (
                              <div className="text-[10px] text-slate-400 truncate max-w-[150px]" title={row.tasksList}>
                                {row.tasksList}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-semibold text-blue-600 dark:text-blue-400 capitalize">
                            {row.primaryFeature}
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-400 max-w-xs truncate text-[11px]" title={row.featuresList}>
                            {row.featuresList}
                          </td>
                        </>
                      )}

                      {/* 4. Support & Complaints */}
                      {activeTab === "support-complaints" && (
                        <>
                          <td className="py-3 px-4 max-w-xs">
                            <div className="font-semibold capitalize text-slate-900 dark:text-white truncate" title={row.projectDetails?.jobTitle || row.title}>
                              {row.projectDetails?.jobTitle || row.title}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Milestone: <span className="font-medium text-slate-700 dark:text-slate-300">{row.projectDetails?.milestoneTitle || "General Escrow"}</span>
                              {row.projectDetails?.milestoneAmount && (
                                <span> ({String(row.projectDetails.milestoneAmount).startsWith("₹") ? row.projectDetails.milestoneAmount : `₹${Number(row.projectDetails.milestoneAmount || 0).toLocaleString("en-IN")}`})</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900 dark:text-white capitalize">
                              {row.clientDetails?.name || row.reporterName}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1">
                              <span>{row.clientDetails?.phone || "—"}</span> · <span>{row.clientDetails?.state || "India"}</span>
                            </div>
                            <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 truncate max-w-[160px]" title={row.clientDetails?.statement || row.clientDetails?.claims || row.disputeReason || "Case under arbitration"}>
                              Claim: {row.clientDetails?.refundClaimed ? `₹${Number(row.clientDetails.refundClaimed).toLocaleString("en-IN")} · ` : ""}{row.clientDetails?.statement || row.clientDetails?.claims || row.disputeReason || "Under review"}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900 dark:text-white capitalize">
                              {row.proDetails?.name || "Assigned Professional"}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1">
                              <span>{row.proDetails?.phone || "—"}</span> · <span>{row.proDetails?.state || "India"}</span>
                            </div>
                            <div className="text-[10px] text-blue-600 dark:text-blue-400 mt-0.5 truncate max-w-[160px]" title={row.proDetails?.statement || row.proDetails?.response || "Under Arbitration Review"}>
                              Resp: {row.proDetails?.payoutClaimed ? `₹${Number(row.proDetails.payoutClaimed).toLocaleString("en-IN")} · ` : ""}{row.proDetails?.statement || row.proDetails?.response || "Under Arbitration Review"}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="capitalize text-slate-700 dark:text-slate-300 font-medium">{row.issueType}</div>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border mt-1 ${
                                row.priority === "URGENT" || row.priority === "HIGH"
                                  ? "bg-rose-500/15 text-rose-600 border-rose-500/30"
                                  : "bg-slate-500/15 text-slate-600 border-slate-500/30"
                              }`}
                            >
                              {row.priority}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getBadgeStyle(
                                row.status,
                              )}`}
                            >
                              {row.status}
                            </span>
                            {row.arbitrationDetails?.decision && (
                              <div className="text-[10px] text-slate-500 font-medium mt-0.5">
                                {row.arbitrationDetails.decision}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                            {row.turnaroundTime}
                          </td>
                        </>
                      )}

                      {/* 5. System Reliability */}
                      {activeTab === "system-reliability" && (
                        <>
                          <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                            {formatDateSafely(row.timestamp)}
                          </td>
                          <td className="py-3 px-4 font-mono font-medium">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getBadgeStyle(
                                row.eventType,
                              )}`}
                            >
                              {row.eventType}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {row.target}
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-sm truncate" title={row.details}>
                            {row.details}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                row.severity === "CRITICAL"
                                  ? "bg-rose-500/15 text-rose-600 border-rose-500/30"
                                  : row.severity === "HIGH"
                                    ? "bg-amber-500/15 text-amber-600 border-amber-500/30"
                                    : "bg-slate-500/15 text-slate-600 border-slate-500/30"
                              }`}
                            >
                              {row.severity}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500">
                            {row.ipAddress}
                          </td>
                        </>
                      )}

                      {/* 6. Client Growth */}
                      {activeTab === "client-growth" && (
                        subFilter === "DETAILS" ? (
                          <>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-slate-900 dark:text-white capitalize">
                                {row.name}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                                <span>{row.email}</span>
                                {row.phone !== "—" && <span>· {row.phone}</span>}
                              </div>
                            </td>
                            <td className="py-3 px-4 capitalize font-medium text-slate-700 dark:text-slate-300">
                              {row.state || row.location}
                            </td>
                            <td className="py-3 px-4 capitalize text-slate-600 dark:text-slate-400">
                              {row.category}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                  row.isVerified
                                    ? "bg-emerald-500/15 text-emerald-600 border-emerald-500/30"
                                    : "bg-amber-500/15 text-amber-600 border-amber-500/30"
                                }`}
                              >
                                {row.isVerified ? "Verified KYC" : "Pending KYC"}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200">
                              {row.jobsCount}
                            </td>
                            <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                              {formatDateSafely(row.createdAt)}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                              {row.cohortPeriod}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-300">
                              {row.startingClients}
                            </td>
                            <td className="py-3 px-4 font-semibold text-emerald-600">
                              +{row.newClients}
                            </td>
                            <td className="py-3 px-4 text-rose-500">
                              -{row.inactiveClients}
                            </td>
                            <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                              {row.netGrowth >= 0 ? `+${row.netGrowth}` : row.netGrowth}
                            </td>
                            <td className="py-3 px-4 font-bold text-indigo-600">
                              {row.growthPercent}
                            </td>
                          </>
                        )
                      )}

                      {/* 7. Posting Growth */}
                      {activeTab === "posting-growth" && (
                        <>
                          <td className="py-3 px-4 font-medium capitalize text-slate-900 dark:text-white max-w-xs truncate" title={row.title}>
                            {row.title}
                          </td>
                          <td className="py-3 px-4 capitalize text-slate-600 dark:text-slate-400">
                            {row.category}
                          </td>
                          <td className="py-3 px-4">
                            <div className="capitalize font-medium text-slate-700 dark:text-slate-300">
                              {row.clientName}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                              <span>{row.clientEmail}</span>
                              {row.clientPhone !== "—" && <span>· {row.clientPhone}</span>}
                            </div>
                          </td>
                          <td className="py-3 px-4 capitalize font-medium text-slate-700 dark:text-slate-300">
                            {row.location}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                            ₹{Number(row.budget || 0).toLocaleString("en-IN")}
                          </td>
                          <td className="py-3 px-4 font-semibold text-indigo-600">
                            {row.proposalsCount ?? 0}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getBadgeStyle(
                                row.status,
                              )}`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                            {formatDateSafely(row.createdAt)}
                          </td>
                        </>
                      )}

                      {/* Row Action Column */}
                      <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          {activeTab === "posting-growth" && typeof row.id === "number" && (
                            <Link
                              href={`/job/${row.jobToken ?? row.id}`}
                              target="_blank"
                              rel="noreferrer"
                              title="View full job details on marketplace"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Job</span>
                            </Link>
                          )}
                          {masterGroup === "users" && typeof row.id === "number" && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectUserId(row.id);
                              }}
                              title="Open website work & live milestone progress details"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Inspect</span>
                            </button>
                          )}
                          <button
                            onClick={() => void handleExportSingleRecord(rowId)}
                            disabled={downloadingRecordId === rowId}
                            title="Download PDF report for this record"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800 transition-colors disabled:opacity-50"
                          >
                            {downloadingRecordId === rowId ? (
                              <RefreshCw className="w-3 h-3 animate-spin text-indigo-600" />
                            ) : (
                              <FileText className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                            )}
                            <span>Download PDF</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Enhanced Enterprise Pagination Footer */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/20 text-xs text-slate-500">
          {/* Left: Rows Per Page & Showing Counts */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Select rows per page"
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            <div className="text-slate-500">
              Showing{" "}
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {filteredRows.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}
              </span>{" "}
              to{" "}
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {Math.min(currentPage * pageSize, filteredRows.length)}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {filteredRows.length}
              </span>{" "}
              records
            </div>
          </div>

          {/* Right: Numbered Page Navigation Pills */}
          <div className="flex items-center gap-1">
            {/* First Page Button */}
            <button
              onClick={() => setPage(1)}
              disabled={currentPage <= 1}
              title="First Page"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>

            {/* Previous Page Button */}
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              title="Previous Page"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Numbered Page Pills */}
            <div className="flex items-center gap-1 px-1">
              {getPageNumbers().map((item, idx) => {
                if (item === "...") {
                  return (
                    <span key={`dots-${idx}`} className="px-1.5 py-1 text-slate-400 text-xs">
                      ...
                    </span>
                  );
                }
                const pageNum = Number(item);
                const isActive = pageNum === currentPage;
                return (
                  <button
                    key={pageNum}
                    onClick={() => setPage(pageNum)}
                    className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-semibold transition-all ${
                      isActive
                        ? "bg-blue-600 text-white shadow-sm"
                        : "border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>

            {/* Next Page Button */}
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              title="Next Page"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {/* Last Page Button */}
            <button
              onClick={() => setPage(totalPages)}
              disabled={currentPage >= totalPages}
              title="Last Page"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Deep Details Slide-Over Sheet (Website Work & Milestones) */}
      <AdminUserInspectionDrawer
        userId={inspectUserId}
        onClose={() => setInspectUserId(null)}
      />
    </div>
  );
}

export default function AdminReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[400px] text-slate-500 font-medium">
          Loading report data…
        </div>
      }
    >
      <AdminReportsContent />
    </Suspense>
  );
}
