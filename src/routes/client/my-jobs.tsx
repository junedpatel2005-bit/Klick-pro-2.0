"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePersistedTab } from "@/lib/use-persisted-tab";
import { replaceNavigationUrl } from "@/lib/navigation-history";
import { toast } from "sonner";
import {
  Archive,
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  ClipboardList,
  MapPin,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { CardListSkeleton } from "@/components/LoadingSkeleton";
import { EditJobModal } from "@/components/client/EditJobModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PaginationControl } from "@/components/ui/pagination-control";
import { formatJobLocationSummary } from "@/lib/client-job-form";
import { capitalizeWords } from "@/lib/utils";

type Job = {
  id: number;
  jobToken?: string;
  title: string | null;
  category?: string | null;
  status: "DRAFT" | "OPEN" | "RUNNING" | "COMPLETED" | "CLOSED";
  projectId: number | null;
  projectToken?: string | null;
  proposalCount: number;
  budgetMin: number | null;
  budgetMax: number | null;
  hourlyRate: number | null;
  timingType: string;
  locationAddress: string | null;
  locationState?: string | null;
  locationDistrict?: string | null;
  workMode?: string | null;
  updatedAt: string;
  createdAt: string;
  jobDate: string | null;
  deadline: string | null;
  agreedAmount?: number | null;
  attachments?: Array<{ id: number }>;
  milestoneStats?: {
    total: number;
    completed: number;
    remaining: number;
  } | null;
};

type Filter = "ALL" | Job["status"] | "SCHEDULED" | "EXPIRED";

const filters: { value: Filter; label: string }[] = [
  { value: "ALL", label: "All projects" },
  { value: "OPEN", label: "Open" },
  { value: "SCHEDULED", label: "Scheduled jobs" },
  { value: "EXPIRED", label: "Expired" },
  { value: "RUNNING", label: "In progress" },
  { value: "DRAFT", label: "Drafts" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CLOSED", label: "Closed" },
];

function jobStatus(job: Job) {
  return job.status;
}

function isExpired(job: Job) {
  if (job.status !== "OPEN" || job.projectId || !job.deadline) return false;
  const startOfTodayUtc = new Date();
  startOfTodayUtc.setUTCHours(0, 0, 0, 0);
  return new Date(job.deadline).getTime() < startOfTodayUtc.getTime();
}

function isScheduled(job: Job) {
  return (
    job.status === "OPEN" &&
    !job.projectId &&
    !isExpired(job) &&
    job.jobDate != null &&
    new Date(job.jobDate).getTime() > Date.now()
  );
}

function readableStatus(status: Job["status"]) {
  if (status === "RUNNING") return "In progress";
  if (status === "COMPLETED") return "Completed";
  if (status === "CLOSED") return "Closed";
  return status[0] + status.slice(1).toLowerCase();
}

function jobBudget(job: Job) {
  if (job.projectId && job.agreedAmount != null) {
    return `₹${job.agreedAmount.toLocaleString("en-IN")}`;
  }
  if (job.timingType === "HOURLY") {
    return job.hourlyRate == null
      ? "Rate not set"
      : `₹${job.hourlyRate.toLocaleString("en-IN")}/hr`;
  }
  if (job.budgetMin == null && job.budgetMax == null) return "Budget not set";
  if (job.budgetMin === job.budgetMax) return `₹${job.budgetMin?.toLocaleString("en-IN")}`;
  return `₹${job.budgetMin?.toLocaleString("en-IN") ?? "—"} – ₹${job.budgetMax?.toLocaleString("en-IN") ?? "—"}`;
}

function statusStyle(status: Job["status"]) {
  if (status === "OPEN")
    return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300";
  if (status === "RUNNING")
    return "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300";
  if (status === "COMPLETED")
    return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300";
  if (status === "DRAFT")
    return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
  return "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400";
}

export default function MyJobs() {
  const router = useRouter();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [status, setStatus] = usePersistedTab<Filter>(
    ["ALL", "OPEN", "SCHEDULED", "EXPIRED", "RUNNING", "DRAFT", "COMPLETED", "CLOSED"] as const,
    "ALL",
  );
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [deletingJobId, setDeletingJobId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editingJobId, setEditingJobId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "newest" | "proposals" | "budget">("recent");

  const load = () =>
    void fetch("/api/v1/client/jobs", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((data) => {
        setJobs(data.jobs);
        setMessage("");
      })
      .catch(() => setMessage("Your projects could not be loaded. Please try again."))
      .finally(() => setLoading(false));

  useEffect(load, []);

  useEffect(() => {
    const checkPosted = () => {
      const isParamPosted =
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("posted") === "1";
      let isSessionPosted = false;
      try {
        isSessionPosted = sessionStorage.getItem("klickpro:job-posted") === "1";
        if (isSessionPosted) sessionStorage.removeItem("klickpro:job-posted");
      } catch {
        /* ignore storage error */
      }

      if (isParamPosted || isSessionPosted) {
        if (isParamPosted) {
          window.history.replaceState(null, "", "/my-jobs");
          replaceNavigationUrl("/my-jobs");
        }
        toast.success("Job posted successfully!", {
          description: "Professionals in this category will be notified.",
          duration: 5000,
        });
      }
    };
    checkPosted();
  }, []);

  const inFlightRef = useRef(false);
  const lastLoadedRef = useRef(0);

  const refresh = (force = false) => {
    const now = Date.now();
    if (!force && inFlightRef.current) return;
    if (!force && now - lastLoadedRef.current < 600) return;
    inFlightRef.current = true;

    void fetch("/api/v1/client/jobs", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((data: { jobs: Job[] }) => {
        setJobs(data.jobs);
        lastLoadedRef.current = Date.now();
      })
      .catch(() => undefined)
      .finally(() => {
        inFlightRef.current = false;
      });
  };

  useEffect(() => {
    const onUpdate = () => refresh(true);
    window.addEventListener("servio:notification", onUpdate);
    window.addEventListener("servio:project-update", onUpdate);
    window.addEventListener("servio:proposal", onUpdate);

    return () => {
      window.removeEventListener("servio:notification", onUpdate);
      window.removeEventListener("servio:project-update", onUpdate);
      window.removeEventListener("servio:proposal", onUpdate);
    };
  }, []);

  const summary = useMemo(
    () => ({
      total: jobs.length,
      open: jobs.filter((job) => jobStatus(job) === "OPEN" && !isScheduled(job) && !isExpired(job)).length,
      scheduled: jobs.filter(isScheduled).length,
      running: jobs.filter((job) => jobStatus(job) === "RUNNING").length,
      drafts: jobs.filter((job) => jobStatus(job) === "DRAFT").length,
      completed: jobs.filter((job) => jobStatus(job) === "COMPLETED").length,
      closed: jobs.filter((job) => jobStatus(job) === "CLOSED").length,
    }),
    [jobs],
  );
  const visible = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const statusFiltered =
      status === "ALL"
        ? jobs
        : status === "SCHEDULED"
          ? jobs.filter(isScheduled)
          : status === "EXPIRED"
            ? jobs.filter(isExpired)
            : jobs.filter(
                (job) =>
                  jobStatus(job) === status &&
                  (status !== "OPEN" || (!isScheduled(job) && !isExpired(job))),
              );
    const filtered = q
      ? statusFiltered.filter((job) =>
          [job.title, job.category, job.locationAddress, job.locationDistrict, job.locationState]
            .filter(Boolean)
            .some((field) => String(field).toLowerCase().includes(q)),
        )
      : statusFiltered;
    return [...filtered].sort((a, b) => {
      if (sortBy === "proposals") {
        const diff = (b.proposalCount ?? 0) - (a.proposalCount ?? 0);
        if (diff !== 0) return diff;
      } else if (sortBy === "budget") {
        const valA = a.agreedAmount ?? a.budgetMax ?? a.budgetMin ?? a.hourlyRate ?? 0;
        const valB = b.agreedAmount ?? b.budgetMax ?? b.budgetMin ?? b.hourlyRate ?? 0;
        if (valB !== valA) return valB - valA;
      } else if (sortBy === "newest") {
        const dateDiff =
          new Date(b.createdAt || b.updatedAt).getTime() -
          new Date(a.createdAt || a.updatedAt).getTime();
        if (dateDiff !== 0) return dateDiff;
      } else {
        const dateDiff =
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime();
        if (dateDiff !== 0) return dateDiff;
      }
      return b.id - a.id;
    });
  }, [jobs, status, searchQuery, sortBy]);

  const PAGE_SIZE = 12;
  const [currentPage, setCurrentPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const paginatedJobs = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return visible.slice(start, start + PAGE_SIZE);
  }, [visible, currentPage]);

  function remove(id: number) {
    setDeletingJobId(id);
  }

  async function confirmRemove() {
    if (!deletingJobId) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/v1/client/jobs/${deletingJobId}`, { method: "DELETE" });
      if (response.ok) {
        toast.success("Draft deleted successfully.");
        setDeletingJobId(null);
        load();
      } else {
        toast.error("The draft could not be deleted.");
      }
    } catch {
      toast.error("Failed to delete draft.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <section className="relative overflow-hidden rounded-3xl border border-primary/10 bg-[linear-gradient(115deg,var(--color-ink),var(--color-primary))] px-6 py-7 text-white shadow-card sm:px-8 sm:py-9">
        <div className="absolute -right-16 -top-24 h-64 w-64 rounded-full bg-cta/20 blur-3xl" />
        <div className="absolute -bottom-28 left-1/3 h-48 w-48 rounded-full bg-white/10 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-white/65">
              Client workspace
            </p>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Your projects, at a glance.
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-white/75 sm:text-base">
              Keep every posting moving—from your first draft to a finished project.
            </p>
          </div>
          <Button
            asChild
            className="w-full bg-white text-primary shadow-lg hover:bg-white/90 sm:w-auto"
          >
            <Link href="/post-job">
              <Plus className="mr-2 h-4 w-4" /> Post a new job
            </Link>
          </Button>
        </div>
      </section>

      <section className="relative z-10 -mt-2 grid gap-3 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-7">
        {[
          {
            label: "Total projects",
            value: summary.total,
            icon: ClipboardList,
            tint: "bg-primary/10 text-primary",
            filter: "ALL" as const,
          },
          {
            label: "Open for proposals",
            value: summary.open,
            icon: BriefcaseBusiness,
            tint: "bg-emerald-500/10 text-emerald-600",
            filter: "OPEN" as const,
          },
          {
            label: "Scheduled",
            value: summary.scheduled,
            icon: CalendarDays,
            tint: "bg-violet-500/10 text-violet-600",
            filter: "SCHEDULED" as const,
          },
          {
            label: "Currently working",
            value: summary.running,
            icon: CircleDollarSign,
            tint: "bg-blue-500/10 text-blue-600",
            filter: "RUNNING" as const,
          },
          {
            label: "Completed",
            value: summary.completed,
            icon: CheckCircle2,
            tint: "bg-emerald-500/10 text-emerald-600",
            filter: "COMPLETED" as const,
          },
          {
            label: "Closed",
            value: summary.closed,
            icon: Archive,
            tint: "bg-slate-500/10 text-slate-600",
            filter: "CLOSED" as const,
          },
          {
            label: "Drafts",
            value: summary.drafts,
            icon: Pencil,
            tint: "bg-amber-500/10 text-amber-600",
            filter: "DRAFT" as const,
          },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => {
              setStatus(item.filter);
              setCurrentPage(1);
            }}
            aria-pressed={status === item.filter}
            className={`rounded-2xl border bg-card p-4 text-left shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${status === item.filter ? "border-primary/60 ring-2 ring-primary/15" : "border-border/80"}`}
          >
            <div className="flex items-center justify-between">
              <div className={`grid h-10 w-10 place-items-center rounded-xl ${item.tint}`}>
                <item.icon className="h-5 w-5" />
              </div>
              {loading ? (
                <span className="h-7 w-10 animate-pulse rounded-md bg-muted/80" />
              ) : (
                <span className="text-2xl font-bold tracking-tight">{item.value}</span>
              )}
            </div>
            <p
              className={`mt-3 text-sm font-medium ${status === item.filter ? "text-primary" : "text-muted-foreground"}`}
            >
              {item.label}
            </p>
          </button>
        ))}
      </section>

      <section className="mt-8">
        <div className="space-y-4 border-b border-border pb-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="shrink-0">
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                Manage projects
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {loading
                  ? "Loading projects…"
                  : `${visible.length} ${visible.length === 1 ? "project" : "projects"} shown`}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center md:flex-1 md:justify-end">
              <div className="relative w-full sm:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search your jobs by title, category, or city..."
                  className="pl-9"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as typeof sortBy);
                  setCurrentPage(1);
                }}
                className="h-10 shrink-0 rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="recent">Sort: Recently updated</option>
                <option value="newest">Newest created</option>
                <option value="proposals">Most proposals</option>
                <option value="budget">Highest budget</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/50 p-1 w-full sm:w-fit">
            {filters.map((filter) => (
              <button
                key={filter.value}
                type="button"
                onClick={() => {
                  setStatus(filter.value);
                  setCurrentPage(1);
                }}
                aria-label={filter.label}
                aria-pressed={status === filter.value}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer sm:text-sm ${
                  status === filter.value
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        {message ? (
          <p className="mt-5 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {message}
          </p>
        ) : null}

        <div className="mt-5 space-y-3">
          {loading ? (
            <CardListSkeleton />
          ) : (
            paginatedJobs.map((job) => {
              const currentStatus = jobStatus(job);
              const expired = isExpired(job);
              const scheduled = isScheduled(job);
              const isDraft = currentStatus === "DRAFT";
              const canEdit = isDraft || (currentStatus === "OPEN" && !job.projectId);
              const href = job.projectId
                ? `/project/${job.projectToken ?? job.projectId}/tracking`
                : `/job/${job.jobToken ?? job.id}`;
              return (
                <article
                  key={job.id}
                  onClick={() => (isDraft ? setEditingJobId(job.id) : router.push(href))}
                  className={`group cursor-pointer rounded-2xl border bg-card p-5 shadow-soft transition-all duration-200 hover:border-primary/25 hover:shadow-card sm:p-6 ${
                    job.proposalCount > 0 && currentStatus === "OPEN" && !expired
                      ? "border-primary/30 shadow-[0_0_0_1px_rgba(59,130,246,0.12)]"
                      : "border-border"
                  }`}
                >
                  <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 flex-1 gap-4">
                      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                        <BriefcaseBusiness className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-base font-semibold sm:text-lg">
                            {capitalizeWords(job.title ?? `Untitled Job`)}
                          </h3>
                          <span
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${
                              expired
                                ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
                                : scheduled
                                  ? "border-violet-200 bg-violet-50 text-violet-700"
                                  : statusStyle(currentStatus)
                            }`}
                          >
                            {expired ? "Expired" : scheduled ? "Scheduled" : readableStatus(currentStatus)}
                          </span>
                          {currentStatus === "OPEN" && !expired && job.proposalCount > 0 && (
                            <span className="animate-pulse rounded-full bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary ring-1 ring-primary/20">
                              {job.proposalCount}{" "}
                              {job.proposalCount === 1 ? "proposal" : "proposals"}
                            </span>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5" />
                            {formatJobLocationSummary(job, "Remote")}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays className="h-3.5 w-3.5" />
                            Updated{" "}
                            {new Date(job.updatedAt).toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>
                          {job.deadline && (
                            <span
                              className={`inline-flex items-center gap-1.5 ${
                                expired ? "font-medium text-rose-600 dark:text-rose-400" : ""
                              }`}
                            >
                              <CalendarDays className="h-3.5 w-3.5" />
                              {expired ? "Expired" : "Deadline"}{" "}
                              {new Date(job.deadline).toLocaleDateString(undefined, {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </span>
                          )}
                          {(job.attachments?.length ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-muted/40 px-2 py-0.5 text-xs font-medium text-foreground/85">
                              <Paperclip className="h-3 w-3 text-primary" />
                              {job.attachments!.length}{" "}
                              {job.attachments!.length === 1 ? "file" : "files"}
                            </span>
                          )}
                        </div>
                        {job.milestoneStats && job.milestoneStats.total > 0 && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>
                                {job.milestoneStats.completed} of {job.milestoneStats.total}{" "}
                                {job.milestoneStats.total === 1 ? "milestone" : "milestones"} done
                              </span>
                            </span>
                            <span className="text-muted-foreground/60">•</span>
                            <span
                              className={
                                job.milestoneStats.remaining > 0
                                  ? "font-semibold text-amber-600 dark:text-amber-400"
                                  : "font-semibold text-emerald-600 dark:text-emerald-400"
                              }
                            >
                              {job.milestoneStats.remaining > 0
                                ? `${job.milestoneStats.remaining} remaining`
                                : "All completed"}
                            </span>
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted/80 ml-1 hidden sm:block">
                              <div
                                className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                                style={{
                                  width: `${Math.round((job.milestoneStats.completed / job.milestoneStats.total) * 100)}%`,
                                }}
                              />
                            </div>
                            <span className="text-[11px] font-semibold text-muted-foreground hidden sm:inline">
                              (
                              {Math.round(
                                (job.milestoneStats.completed / job.milestoneStats.total) * 100,
                              )}
                              %)
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                      <div className="min-w-28">
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                          {job.projectId && job.agreedAmount != null
                            ? "Agreed budget"
                            : job.timingType === "HOURLY"
                              ? "Hourly rate"
                              : "Project budget"}
                        </p>
                        <p className="mt-1 font-semibold text-foreground">{jobBudget(job)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {isDraft ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Delete draft"
                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            onClick={(event) => {
                              event.stopPropagation();
                              void remove(job.id);
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        ) : null}
                        {canEdit && !isDraft ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={(event) => {
                              event.stopPropagation();
                              setEditingJobId(job.id);
                            }}
                          >
                            <Pencil className="mr-1.5 h-3.5 w-3.5" />
                            Edit
                          </Button>
                        ) : null}
                        {isDraft ? (
                          <Button
                            type="button"
                            className="group/button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setEditingJobId(job.id);
                            }}
                          >
                            Continue
                            <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover/button:translate-x-0.5" />
                          </Button>
                        ) : (
                          <Button asChild className="group/button">
                            <Link href={href} onClick={(event) => event.stopPropagation()}>
                              {currentStatus === "COMPLETED"
                                ? "View completed project"
                                : currentStatus === "CLOSED"
                                  ? job.projectId
                                    ? "View closed project"
                                    : "View closed job"
                                  : job.projectId
                                    ? "Track project"
                                    : "View job"}
                              <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover/button:translate-x-0.5" />
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
          {!loading && !visible.length && !message ? (
            <div className="rounded-2xl border border-dashed border-primary/25 bg-primary/[0.025] px-6 py-14 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <BriefcaseBusiness className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-lg font-semibold">
                {status === "ALL" ? "Ready to hire great talent?" : "No projects in this view"}
              </h3>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                {status === "ALL"
                  ? "Post your first job and start receiving proposals from qualified professionals."
                  : "Choose another filter or post a new job to get started."}
              </p>
              {status === "ALL" ? (
                <Button asChild className="mt-6">
                  <Link href="/post-job">
                    <Plus className="mr-2 h-4 w-4" />
                    Post a job
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {!loading && visible.length > 0 && (
          <PaginationControl
            currentPage={currentPage}
            totalItems={visible.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
            className="mt-6 border-t border-border/60 pt-4"
          />
        )}
      </section>

      <ConfirmDialog
        open={deletingJobId !== null}
        onOpenChange={(open) => !open && setDeletingJobId(null)}
        title="Delete Draft Job?"
        description="Are you sure you want to delete this draft? This will permanently remove it from your projects."
        confirmLabel="Delete Draft"
        variant="destructive"
        loading={deleting}
        onConfirm={confirmRemove}
      />

      <EditJobModal
        jobId={editingJobId}
        open={editingJobId !== null}
        onOpenChange={(open) => {
          if (!open) setEditingJobId(null);
        }}
        onSaved={() => {
          refresh(true);
        }}
      />
    </>
  );
}
