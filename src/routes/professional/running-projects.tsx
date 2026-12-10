"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePersistedTab } from "@/lib/use-persisted-tab";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Heart,
  Search,
  UserRound,
  FileText,
  Download,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PaginationControl } from "@/components/ui/pagination-control";
import { CardListSkeleton } from "@/components/LoadingSkeleton";
import { capitalizeWords, capitalizeFirst } from "@/lib/utils";

type RunningProject = {
  id: number;
  projectToken?: string;
  jobTitle: string | null;
  clientName: string | null;
  status: string;
  acceptedAt: string;
  deadline: string | null;
  budget: number | null;
  timingType: string;
  progress: number;
  milestones: {
    id: number;
    title: string;
    status: string;
    isCompleted: boolean;
  }[];
  currentStage: string | null;
};

type CompletedProject = {
  id: number;
  projectToken?: string;
  jobTitle: string | null;
  clientName: string | null;
  completedAt: string;
  amount: number;
  currency: string;
};

type ClosedProject = {
  id: number;
  projectToken?: string;
  jobTitle: string | null;
  clientName: string | null;
  closedAt: string;
};

type AppliedJob = {
  id: number;
  jobId: number;
  jobToken?: string;
  jobTitle: string;
  clientName: string;
  bidAmount: number | null;
  hourlyRate: number | null;
  totalJobHours: number | null;
  duration: string | null;
  coverLetter: string | null;
  status: string;
  lastActorRole: string | null;
  projectId: number | null;
  createdAt: string;
};

function displayStatus(status: string) {
  return status
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

type FilterTab = "all_active" | "in_progress" | "needs_action" | "applied" | "completed" | "closed";

function money(project: RunningProject) {
  if (project.budget == null) return "Amount pending";
  return project.timingType === "HOURLY"
    ? `₹${project.budget.toLocaleString()}/hr`
    : `₹${project.budget.toLocaleString()}`;
}

export default function RunningProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<RunningProject[]>([]);
  const [completedProjects, setCompletedProjects] = useState<CompletedProject[]>([]);
  const [closedProjects, setClosedProjects] = useState<ClosedProject[]>([]);
  const [appliedJobs, setAppliedJobs] = useState<AppliedJob[]>([]);
  const [savedJobsCount, setSavedJobsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = usePersistedTab<FilterTab>(
    ["all_active", "in_progress", "needs_action", "applied", "completed", "closed"] as const,
    "all_active",
  );

  const inFlightRef = useRef(false);
  const lastLoadedRef = useRef(0);

  const loadProjects = useCallback(async (silent = false) => {
    const now = Date.now();
    if (silent) {
      if (inFlightRef.current) return;
      if (now - lastLoadedRef.current < 600) return;
    }
    inFlightRef.current = true;
    if (!silent) setLoading(true);
    try {
      const response = await fetch("/api/v1/portal/professional-jobs", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = (await response.json()) as {
        activeProjects?: RunningProject[];
        completedProjects?: CompletedProject[];
        closedProjects?: ClosedProject[];
        savedJobs?: { id: number }[];
        proposals?: AppliedJob[];
      };
      setProjects(data.activeProjects ?? []);
      setCompletedProjects(data.completedProjects ?? []);
      setClosedProjects(data.closedProjects ?? []);
      setSavedJobsCount(data.savedJobs?.length ?? 0);
      // Only show proposals for jobs that haven't been awarded yet (exclude accepted projects)
      const pendingProposals = (data.proposals ?? []).filter(
        (proposal) => proposal.status !== "ACCEPTED" && !proposal.projectId,
      );
      setAppliedJobs(pendingProposals);
      lastLoadedRef.current = Date.now();
      setError("");
    } catch {
      if (!silent) setError("Your active projects could not be loaded.");
    } finally {
      inFlightRef.current = false;
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    const onUpdate = () => void loadProjects(true);
    window.addEventListener("servio:notification", onUpdate);
    window.addEventListener("servio:project-update", onUpdate);
    window.addEventListener("servio:proposal", onUpdate);

    return () => {
      window.removeEventListener("servio:notification", onUpdate);
      window.removeEventListener("servio:project-update", onUpdate);
      window.removeEventListener("servio:proposal", onUpdate);
    };
  }, [loadProjects]);

  const inProgress = projects.filter((project) => project.status === "IN_PROGRESS").length;
  const needsActionCount = projects.length - inProgress;

  const visibleProjects = useMemo(() => {
    const term = search.trim().toLowerCase();
    return projects
      .filter((project) => {
        if (filterTab === "in_progress") return project.status === "IN_PROGRESS";
        if (filterTab === "needs_action") return project.status !== "IN_PROGRESS";
        return true;
      })
      .filter(
        (project) =>
          !term ||
          [project.jobTitle, project.clientName, project.status].some((value) =>
            value?.toLowerCase().includes(term),
          ),
      );
  }, [projects, search, filterTab]);

  const visibleCompletedProjects = useMemo(() => {
    const term = search.trim().toLowerCase();
    return completedProjects.filter(
      (project) =>
        !term ||
        [project.jobTitle, project.clientName, "completed"].some((value) =>
          value?.toLowerCase().includes(term),
        ),
    );
  }, [completedProjects, search]);

  const visibleClosedProjects = useMemo(() => {
    const term = search.trim().toLowerCase();
    return closedProjects.filter(
      (project) =>
        !term ||
        [project.jobTitle, project.clientName, "closed"].some((value) =>
          value?.toLowerCase().includes(term),
        ),
    );
  }, [closedProjects, search]);

  const visibleAppliedJobs = useMemo(() => {
    const term = search.trim().toLowerCase();
    return appliedJobs
      .filter((item) => item.status !== "ACCEPTED" && !item.projectId)
      .filter(
        (item) =>
          !term ||
          [item.jobTitle, item.clientName, item.status, item.coverLetter].some((value) =>
            value?.toLowerCase().includes(term),
          ),
      );
  }, [appliedJobs, search]);

  const PAGE_SIZE = 12;
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [filterTab, search]);

  const paginatedProjects = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return visibleProjects.slice(start, start + PAGE_SIZE);
  }, [visibleProjects, currentPage]);

  const paginatedAppliedJobs = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return visibleAppliedJobs.slice(start, start + PAGE_SIZE);
  }, [visibleAppliedJobs, currentPage]);

  const paginatedCompletedProjects = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return visibleCompletedProjects.slice(start, start + PAGE_SIZE);
  }, [visibleCompletedProjects, currentPage]);

  const paginatedClosedProjects = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return visibleClosedProjects.slice(start, start + PAGE_SIZE);
  }, [visibleClosedProjects, currentPage]);

  const currentTotalItems = useMemo(() => {
    if (filterTab === "applied") return visibleAppliedJobs.length;
    if (filterTab === "completed") return visibleCompletedProjects.length;
    if (filterTab === "closed") return visibleClosedProjects.length;
    return visibleProjects.length;
  }, [filterTab, visibleAppliedJobs, visibleCompletedProjects, visibleClosedProjects, visibleProjects]);
  const totalValue = projects.reduce(
    (sum, project) => sum + (project.timingType === "HOURLY" ? 0 : (project.budget ?? 0)),
    0,
  );
  const averageProgress = projects.length
    ? Math.round(projects.reduce((sum, project) => sum + project.progress, 0) / projects.length)
    : 0;

  const tabs: Array<{
    key: FilterTab;
    label: string;
    count: number;
  }> = [
    { key: "all_active", label: "All Active", count: projects.length },
    { key: "in_progress", label: "In Progress", count: inProgress },
    { key: "needs_action", label: "Needs Action", count: needsActionCount },
    { key: "applied", label: "Applied Jobs", count: appliedJobs.length },
    { key: "completed", label: "Completed", count: completedProjects.length },
    { key: "closed", label: "Closed", count: closedProjects.length },
  ];

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <section className="rounded-2xl border border-border/80 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 p-6 text-white shadow-xs">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/90">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Active Projects
              </span>
              {projects.length > 0 && (
                <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/85 tabular-nums">
                  {averageProgress}% avg progress
                </span>
              )}
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Keep your work moving.
            </h1>
            <p className="mt-1 max-w-xl text-sm text-white/75">
              Track delivery, stay ahead of deadlines, and manage every client milestone cleanly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              asChild
              className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold"
            >
              <Link href="/professional/my-jobs">
                <Search className="mr-1.5 h-4 w-4" /> Find Jobs
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="border-white/20 bg-white/10 text-white hover:bg-white/20"
            >
              <Link href="/professional/reports">
                <FileText className="mr-1.5 h-4 w-4" /> Reports &amp; Statements
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* KPI Metrics Row */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          icon={CircleDollarSign}
          label="Active value"
          value={`₹${totalValue.toLocaleString("en-IN")}`}
          note={`${projects.length} active · ${completedProjects.length} completed`}
          tint="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          onClick={() => setFilterTab("all_active")}
          loading={loading}
        />
        <Metric
          icon={Clock3}
          label="In progress"
          value={inProgress}
          note={`${needsActionCount} needing action`}
          tint="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
          onClick={() => setFilterTab("in_progress")}
          loading={loading}
        />
        <Metric
          icon={FileText}
          label="Applied jobs"
          value={appliedJobs.length}
          note="Submitted proposals"
          tint="bg-sky-500/10 text-sky-600 dark:text-sky-400"
          onClick={() => setFilterTab("applied")}
          loading={loading}
        />
        <Metric
          icon={Heart}
          label="Saved jobs"
          value={savedJobsCount}
          note="Bookmarked postings"
          tint="bg-rose-500/10 text-rose-600 dark:text-rose-400"
          href="/professional/my-jobs?view=saved"
          loading={loading}
        />
      </section>

      <section>
        {/* Unified filter tabs and search bar */}
        <div className="flex flex-col gap-3.5 border-b border-border/70 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border/80 bg-muted/50 p-1 no-scrollbar">
            {tabs.map((tab) => {
              const isActive = filterTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterTab(tab.key)}
                  aria-pressed={isActive}
                  className={`inline-flex whitespace-nowrap items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                      isActive
                        ? "bg-primary-foreground/20 text-primary-foreground font-bold"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-9 w-full rounded-xl border border-input bg-card pl-9 pr-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
              placeholder="Search projects or clients"
            />
          </div>
        </div>
        {error ? (
          <p className="mt-5 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="mt-5 space-y-4">
          {loading ? (
            <CardListSkeleton count={2} />
          ) : filterTab === "all_active" ||
            filterTab === "in_progress" ||
            filterTab === "needs_action" ? (
            paginatedProjects.map((project) => (
              <article
                key={project.id}
                onClick={() => router.push(`/project/${project.projectToken ?? project.id}/tracking`)}
                className="group cursor-pointer overflow-hidden rounded-2xl border border-border/80 bg-card shadow-xs transition-colors hover:border-primary/40"
              >
                <div className="p-5 sm:p-6">
                  <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 flex-1 gap-4">
                      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                        <BriefcaseBusiness className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-display text-base font-bold text-foreground group-hover:text-primary transition-colors sm:text-lg">
                            {capitalizeWords(project.jobTitle ?? "Active Project")}
                          </h3>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                              project.status === "REVISION_REQUESTED"
                                ? "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                : "border-primary/25 bg-primary/10 text-primary"
                            }`}
                          >
                            {displayStatus(project.status)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                          {capitalizeFirst(project.currentStage ?? "Project setup and planning")}
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <UserRound className="h-3.5 w-3.5" />
                            {capitalizeWords(project.clientName ?? "Client")}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays className="h-3.5 w-3.5" />
                            {project.deadline
                              ? `Due ${new Date(project.deadline).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
                              : `Started ${new Date(project.acceptedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-5 border-t border-border/60 pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                      <div>
                        <p className="text-[11px] font-medium text-muted-foreground">
                          Agreed value
                        </p>
                        <p className="mt-0.5 font-display text-base font-bold text-foreground tabular-nums">
                          {money(project)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button asChild size="sm">
                          <Link
                            href={`/project/${project.projectToken ?? project.id}/tracking`}
                            onClick={(event) => event.stopPropagation()}
                          >
                            {project.status === "AWAITING_PROFESSIONAL_CONFIRMATION" ? (
                              <>
                                <span className="hidden sm:inline">Confirm completion</span>
                                <span className="sm:hidden">Confirm</span>
                              </>
                            ) : (
                              <>
                                <span className="hidden sm:inline">
                                  {project.status === "REVISION_REQUESTED"
                                    ? "Open revision"
                                    : "View workspace"}
                                </span>
                                <span className="sm:hidden">View</span>
                              </>
                            )}
                            <ArrowRight className="ml-1.5 h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  </div>
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium text-muted-foreground">Project progress</span>
                      <span className="font-bold text-primary tabular-nums">{project.progress}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-500"
                        style={{ width: `${Math.min(Math.max(project.progress, 0), 100)}%` }}
                      />
                    </div>
                    {project.milestones.length > 0 && (() => {
                      const orderedMilestones = [...project.milestones].sort((a, b) => a.id - b.id);
                      return (
                      <div className="mt-4 rounded-xl border border-border/70 bg-muted/20 p-3 sm:p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="text-muted-foreground flex items-center gap-2">
                            <span>Milestones</span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              {orderedMilestones.filter((m) => m.isCompleted).length} of{" "}
                              {orderedMilestones.length} Done
                            </span>
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {orderedMilestones.length} Milestone
                            {orderedMilestones.length === 1 ? "" : "s"}
                          </span>
                        </div>

                        {/* Milestone Stepper Dots */}
                        <div className="flex items-center gap-2 py-1">
                          {orderedMilestones.map((milestone, idx) => (
                            <div key={milestone.id} className="flex flex-1 items-center gap-1.5">
                              <div
                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                                  milestone.isCompleted
                                    ? "bg-emerald-500 text-white"
                                    : milestone.status === "AWAITING_CLIENT_REVIEW" ||
                                        milestone.status === "IN_PROGRESS"
                                      ? "bg-amber-500 text-white"
                                      : "bg-muted text-muted-foreground border border-border"
                                }`}
                                title={`${milestone.title} - ${milestone.isCompleted ? "Done" : milestone.status}`}
                              >
                                {milestone.isCompleted ? "✓" : idx + 1}
                              </div>
                              {idx < orderedMilestones.length - 1 && (
                                <div
                                  className={`h-1 flex-1 rounded-full ${
                                    milestone.isCompleted ? "bg-emerald-500" : "bg-muted"
                                  }`}
                                />
                              )}
                            </div>
                          ))}
                        </div>

                        {/* Milestone rows */}
                        <div className="space-y-1.5 pt-1.5 border-t border-border/50">
                          {orderedMilestones.map((milestone, index) => (
                            <div
                              key={milestone.id}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`h-2 w-2 shrink-0 rounded-full ${
                                    milestone.isCompleted
                                      ? "bg-emerald-500"
                                      : milestone.status === "AWAITING_CLIENT_REVIEW" ||
                                          milestone.status === "IN_PROGRESS"
                                        ? "bg-amber-500"
                                        : "bg-muted-foreground/30"
                                  }`}
                                />
                                <span className="truncate font-medium text-foreground">
                                  {index + 1}. {capitalizeWords(milestone.title)}
                                </span>
                              </div>
                              <div className="shrink-0">
                                {milestone.isCompleted ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                                    <CheckCircle2 className="h-3 w-3" />
                                    Done
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-muted-foreground">
                                    {displayStatus(milestone.status)}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      );
                    })()}
                  </div>
                </div>
              </article>
            ))
          ) : filterTab === "applied" ? (
            paginatedAppliedJobs.map((proposal) => {
              const isRejected = proposal.status === "REJECTED";
              const isRevision = proposal.status === "REVISION_REQUESTED";

              return (
                <article
                  key={proposal.id}
                  onClick={() => router.push(`/professional/job/${proposal.jobToken ?? proposal.jobId}`)}
                  className="group cursor-pointer overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:border-primary/40 hover:shadow-card"
                >
                  <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    <div className="flex min-w-0 gap-4">
                      <div
                        className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${
                          isRejected
                            ? "bg-rose-500/10 text-rose-600"
                            : isRevision
                              ? "bg-amber-500/10 text-amber-600"
                              : "bg-indigo-500/10 text-indigo-600"
                        }`}
                      >
                        <FileText className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-lg font-semibold group-hover:text-primary transition-colors">
                            {capitalizeWords(proposal.jobTitle)}
                          </h3>
                          <span
                            className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.13em] border ${
                              isRejected
                                ? "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20"
                                : isRevision
                                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20"
                                  : "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20"
                            }`}
                          >
                            {isRejected
                              ? "Declined"
                              : isRevision
                                ? "Revision Requested"
                                : "Application Submitted"}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Client: <span className="font-medium text-foreground">{capitalizeWords(proposal.clientName)}</span> · Applied on{" "}
                          {new Date(proposal.createdAt).toLocaleDateString()}
                        </p>
                        {proposal.coverLetter && (
                          <p className="mt-2 text-xs text-muted-foreground line-clamp-2 max-w-2xl bg-muted/40 p-2 rounded-lg">
                            "{capitalizeFirst(proposal.coverLetter)}"
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col sm:items-end gap-2 shrink-0">
                      <div className="text-sm sm:text-right">
                        <span className="text-xs text-muted-foreground block">Proposed Bid</span>
                        <span className="text-base font-bold text-foreground">
                          {proposal.bidAmount != null
                            ? `₹${proposal.bidAmount.toLocaleString("en-IN")}`
                            : proposal.hourlyRate != null
                              ? `₹${proposal.hourlyRate.toLocaleString("en-IN")}/hr`
                              : "Custom Proposal"}
                        </span>
                      </div>
                      <Button variant="outline" size="sm" asChild>
                        <Link
                          href={`/professional/job/${proposal.jobToken ?? proposal.jobId}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          View Job Details <ArrowRight className="ml-1.5 h-4 w-4" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })
          ) : filterTab === "completed" ? (
            paginatedCompletedProjects.map((project) => (
              <article
                key={project.id}
                onClick={() => router.push(`/project/${project.projectToken ?? project.id}/tracking`)}
                className="group cursor-pointer overflow-hidden rounded-2xl border border-emerald-200 bg-card shadow-soft transition-all hover:border-emerald-400 hover:shadow-card"
              >
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                  <div className="flex min-w-0 gap-4">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600">
                      <BriefcaseBusiness className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-lg font-semibold">
                          {capitalizeWords(project.jobTitle ?? "Completed Project")}
                        </h3>
                        <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.13em] text-emerald-700">
                          Completed
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {capitalizeWords(project.clientName ?? "Client")} · Completed{" "}
                        {new Date(project.completedAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" asChild title="Download Full Project PDF">
                      <a
                        href={`/api/v1/portal/projects/${project.projectToken ?? project.id}/export`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Download className="mr-1.5 h-4 w-4 text-primary" /> PDF
                      </a>
                    </Button>
                    <Button asChild size="sm">
                      <Link
                        href={`/project/${project.projectToken ?? project.id}/tracking`}
                        onClick={(event) => event.stopPropagation()}
                      >
                        View project <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </article>
            ))
          ) : (
            paginatedClosedProjects.map((project) => (
              <article
                key={project.id}
                onClick={() => router.push(`/project/${project.projectToken ?? project.id}/tracking`)}
                className="group cursor-pointer overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:border-muted-foreground/40 hover:shadow-card"
              >
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                  <div className="flex min-w-0 gap-4">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-muted text-muted-foreground">
                      <BriefcaseBusiness className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-lg font-semibold text-muted-foreground">
                          {capitalizeWords(project.jobTitle ?? "Closed Project")}
                        </h3>
                        <span className="rounded-full bg-slate-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.13em] text-slate-600 dark:text-slate-400">
                          Closed
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {capitalizeWords(project.clientName ?? "Client")} · Closed{" "}
                        {new Date(project.closedAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <Button variant="outline" asChild>
                    <Link
                      href={`/project/${project.projectToken ?? project.id}/tracking`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      View details <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </article>
            ))
          )}
          {!loading &&
          !error &&
          (filterTab === "completed"
            ? !visibleCompletedProjects.length
            : filterTab === "closed"
              ? !visibleClosedProjects.length
              : filterTab === "applied"
                ? !visibleAppliedJobs.length
                : !visibleProjects.length) ? (
            <div className="rounded-2xl border border-dashed border-primary/25 bg-primary/[0.025] px-6 py-14 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                {filterTab === "applied" ? (
                  <FileText className="h-6 w-6" />
                ) : (
                  <BriefcaseBusiness className="h-6 w-6" />
                )}
              </div>
              <h3 className="mt-4 text-lg font-semibold">
                {filterTab === "completed"
                  ? "No completed projects yet"
                  : filterTab === "closed"
                    ? "No closed projects yet"
                    : filterTab === "applied"
                      ? search
                        ? "No applied jobs match your search"
                        : "You haven't applied to any jobs yet"
                      : filterTab === "in_progress"
                        ? search
                          ? "No in-progress projects match your search"
                          : "No projects currently in progress"
                        : filterTab === "needs_action"
                          ? search
                            ? "No action-pending projects match your search"
                            : "No projects requiring action right now"
                          : search
                            ? "No matching projects"
                            : "No active projects yet"}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {filterTab === "completed"
                  ? "Completed projects will appear here after a project is confirmed."
                  : filterTab === "closed"
                    ? "Closed or cancelled projects will appear here."
                    : filterTab === "applied"
                      ? "Jobs you apply to will appear here so you can track your submitted proposals before they are accepted."
                      : filterTab === "needs_action"
                        ? "Projects awaiting your review, client response, or revisions will appear here."
                        : search
                          ? "Try another project or client name."
                          : "Accepted client work will appear here when it starts."}
              </p>
              {filterTab === "applied" && (
                <div className="mt-5">
                  <Button asChild>
                    <Link href="/professional/my-jobs">Browse Open Jobs</Link>
                  </Button>
                </div>
              )}
              {!search && filterTab === "all_active" && (
                <Button asChild className="mt-6">
                  <Link href="/professional/my-jobs">Browse open jobs</Link>
                </Button>
              )}
            </div>
          ) : null}
        </div>

        {!loading && currentTotalItems > 0 && (
          <PaginationControl
            currentPage={currentPage}
            totalItems={currentTotalItems}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
            className="mt-6 border-t border-border/60 pt-4"
          />
        )}
      </section>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  note,
  tint,
  href,
  loading,
  onClick,
}: {
  icon: typeof BriefcaseBusiness;
  label: string;
  value: string | number;
  note?: string;
  tint: string;
  href?: string;
  loading?: boolean;
  onClick?: () => void;
}) {
  const content = (
    <>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <div className={`grid h-9 w-9 place-items-center rounded-xl ${tint}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      {loading ? (
        <div className="mt-2 h-8 w-20 animate-pulse rounded-md bg-muted/80" />
      ) : (
        <p className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground tabular-nums">
          {value}
        </p>
      )}
      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>{note ?? ""}</span>
        {(href || onClick) && (
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        )}
      </div>
    </>
  );
  if (href)
    return (
      <Link
        href={href}
        className="group block rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-colors hover:border-primary/40"
      >
        {content}
      </Link>
    );
  if (onClick)
    return (
      <button
        type="button"
        onClick={onClick}
        className="group block w-full cursor-pointer rounded-2xl border border-border/80 bg-card p-5 text-left shadow-xs transition-colors hover:border-primary/40"
      >
        {content}
      </button>
    );
  return <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs">{content}</div>;
}
