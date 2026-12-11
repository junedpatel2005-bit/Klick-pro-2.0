"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePersistedTab } from "@/lib/use-persisted-tab";
import { toast } from "sonner";
import {
  Activity,
  ArrowRight,
  BellRing,
  Bookmark,
  BriefcaseBusiness,
  Calendar,
  CheckCircle2,
  Clock3,
  CreditCard,
  FileText,
  Plus,
  Search,
  Send,
  Star,
  Tag,
  TrendingUp,
  UsersRound,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardSkeleton } from "@/components/LoadingSkeleton";
import { DashboardReminderBanner } from "@/components/DashboardReminderBanner";
import { capitalizeFirst, capitalizeWords } from "@/lib/utils";

type DashboardData = {
  user: {
    firstName: string;
    lastName?: string;
    avatarUrl?: string | null;
    averageRating: number;
    phoneVerifiedAt: string | null;
    hasClientProfile?: boolean;
  };
  walletBalance?: number;
  spent: number;
  projectSummary: { total: number; open: number; running: number; drafts: number };
  jobs: {
    id: number;
    jobToken?: string;
    title: string;
    category: string;
    status: string;
    budgetMin: number | null;
    budgetMax: number | null;
    createdAt: string;
    _count: { favoriteJobs: number };
  }[];
  proposals: {
    id: number;
    jobId: number;
    jobToken?: string;
    professionalId: number;
    professionalName: string;
    bidAmount: number;
    duration: string;
    coverLetter: string;
  }[];
  hireRequests: {
    id: number;
    jobId: number;
    jobToken?: string;
    professionalId: number;
    professionalName: string;
    bidAmount: number;
    duration: string;
    coverLetter: string;
    status: string;
  }[];
  notifications: {
    id: number;
    title: string;
    description: string | null;
    createdAt: string;
    readAt: string | null;
  }[];
};

function formatBudget(job: DashboardData["jobs"][number]) {
  if (job.budgetMin == null && job.budgetMax == null) return "Budget pending";
  return `₹${job.budgetMin?.toLocaleString("en-IN") ?? "—"} – ₹${job.budgetMax?.toLocaleString("en-IN") ?? "—"}`;
}

function getJobStatusBadge(status: string) {
  switch (status.toUpperCase()) {
    case "OPEN":
      return {
        label: "Open for Bids",
        classes: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        dotColor: "bg-emerald-500",
      };
    case "RUNNING":
      return {
        label: "In Progress",
        classes: "border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
        dotColor: "bg-indigo-500",
      };
    case "COMPLETED":
      return {
        label: "Completed",
        classes: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
        dotColor: "bg-sky-500",
      };
    case "DRAFT":
      return {
        label: "Draft",
        classes: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
        dotColor: "bg-amber-500",
      };
    default:
      return {
        label: capitalizeFirst(status),
        classes: "border-border bg-muted text-muted-foreground",
        dotColor: "bg-muted-foreground",
      };
  }
}

export default function Dashboard() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = usePersistedTab<"proposals" | "hireRequests">(
    ["proposals", "hireRequests"] as const,
    "proposals",
  );
  const [phoneReminderDismissed, setPhoneReminderDismissed] = useState(false);
  const [setupReminderDismissed, setSetupReminderDismissed] = useState(false);
  const inFlightRef = useRef(false);
  const lastLoadedRef = useRef(0);

  const loadDashboard = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && inFlightRef.current) return;
      if (!force && now - lastLoadedRef.current < 600) return;
      inFlightRef.current = true;
      try {
        const response = await fetch("/api/v1/dashboard", { cache: "no-store" });
        if (!response.ok) throw new Error();
        const nextData = (await response.json()) as DashboardData;
        setData(nextData);
        setError(null);
        lastLoadedRef.current = Date.now();

        // Alert once per login session if client wallet is in minus
        if (nextData.walletBalance !== undefined && nextData.walletBalance < 0) {
          try {
            const alreadyAlerted = window.sessionStorage.getItem(
              "klickpro_negative_wallet_alerted",
            );
            if (!alreadyAlerted) {
              window.sessionStorage.setItem("klickpro_negative_wallet_alerted", "true");
              toast.error(
                `Your wallet balance is -₹${Math.abs(nextData.walletBalance).toLocaleString("en-IN")}. Please add funds to clear your dues.`,
                {
                  duration: 7000,
                  action: {
                    label: "Clear Dues",
                    onClick: () => router.push("/earnings"),
                  },
                },
              );
            }
          } catch {
            // ignore session storage access errors
          }
        }
      } catch {
        setError("Sign in as a client to view your dashboard.");
      } finally {
        inFlightRef.current = false;
      }
    },
    [router],
  );

  useEffect(() => {
    setPhoneReminderDismissed(
      window.localStorage.getItem("servio-phone-reminder-dismissed") === "1",
    );
    try {
      setSetupReminderDismissed(
        window.sessionStorage.getItem("klickpro-client-setup-reminder-dismissed") === "1",
      );
    } catch {
      // ignore sessionStorage errors
    }
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const onCustomUpdate = () => void loadDashboard();
    window.addEventListener("servio:notification", onCustomUpdate);
    window.addEventListener("servio:project-update", onCustomUpdate);
    window.addEventListener("servio:proposal", onCustomUpdate);

    return () => {
      window.removeEventListener("servio:notification", onCustomUpdate);
      window.removeEventListener("servio:project-update", onCustomUpdate);
      window.removeEventListener("servio:proposal", onCustomUpdate);
    };
  }, [loadDashboard]);

  if (error) {
    return (
      <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-6 text-sm text-destructive">
        {error}
      </div>
    );
  }

  if (!data) {
    return <DashboardSkeleton />;
  }

  const fullName = capitalizeWords(`${data.user.firstName} ${data.user.lastName ?? ""}`.trim());
  const firstInitial = (data.user.firstName || "C").charAt(0).toUpperCase();
  const lastInitial = (data.user.lastName || "").charAt(0).toUpperCase();
  const initials = (firstInitial + lastInitial).toUpperCase();
  const walletBal = data.walletBalance ?? 0;

  return (
    <div className="space-y-6">
      {/* Profile Setup / Phone Reminder Notice */}
      {!data.user.hasClientProfile && !setupReminderDismissed ? (
        <DashboardReminderBanner
          title="Your profile setup is remaining"
          description={
            data.user.phoneVerifiedAt
              ? "Complete your client profile and primary address so local professionals can reach you."
              : "Complete your client profile, verify your phone number, and add your primary address."
          }
          actionHref="/client/setup?from=dashboard"
          actionLabel="Complete profile"
          dismissLabel="Dismiss profile setup reminder"
          onDismiss={() => {
            try {
              window.sessionStorage.setItem("klickpro-client-setup-reminder-dismissed", "1");
            } catch {
              // ignore sessionStorage errors
            }
            setSetupReminderDismissed(true);
          }}
        />
      ) : !data.user.phoneVerifiedAt && !phoneReminderDismissed ? (
        <DashboardReminderBanner
          title="Your phone number is not verified"
          description="Verify your phone number from your profile to keep your account safe and receive instant job updates."
          actionHref="/client/setup?from=dashboard"
          actionLabel="Verify phone"
          dismissLabel="Dismiss phone verification reminder"
          onDismiss={() => {
            window.localStorage.setItem("servio-phone-reminder-dismissed", "1");
            setPhoneReminderDismissed(true);
          }}
        />
      ) : null}

      {/* Workspace Header */}
      <section className="rounded-2xl border border-border/80 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 p-6 text-white shadow-xs">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-white/10 ring-1 ring-white/20">
              {data.user.avatarUrl ? (
                <img
                  src={data.user.avatarUrl}
                  alt={fullName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary via-indigo-600 to-violet-700 text-lg font-bold font-display text-white">
                  {initials}
                </div>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/90">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Client Workspace
                </span>
                {data.user.averageRating > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 tabular-nums">
                    <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                    {data.user.averageRating.toFixed(1)}
                  </span>
                )}
              </div>

              <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Good to see you, <span className="capitalize">{capitalizeWords(data.user.firstName)}</span>
              </h1>
              <p className="mt-0.5 text-sm text-white/75">
                Track active jobs, review proposals, and manage milestone payments in one place.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              asChild
              className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold"
            >
              <Link href="/post-job">
                <Plus className="mr-1.5 h-4 w-4" />
                Post a new job
              </Link>
            </Button>

            <Button
              asChild
              variant="outline"
              className="border-white/20 bg-white/10 text-white hover:bg-white/20"
            >
              <Link href="/discover">
                <UsersRound className="mr-1.5 h-4 w-4" />
                Browse Talent
              </Link>
            </Button>

            <Button
              asChild
              variant="outline"
              className="border-white/20 bg-white/10 text-white hover:bg-white/20"
            >
              <Link href="/earnings">
                <Wallet className="mr-1.5 h-4 w-4" />
                Wallet
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* KPI Metrics Row */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/earnings"
          className="group rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-colors hover:border-primary/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Wallet balance</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground tabular-nums">
            ₹{walletBal.toLocaleString("en-IN")}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span
              className={
                walletBal < 0
                  ? "font-medium text-rose-600 dark:text-rose-400"
                  : walletBal === 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400"
              }
            >
              {walletBal < 0 ? "Dues pending" : walletBal === 0 ? "Zero balance" : "Ready for escrow"}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </div>
        </Link>

        <Link
          href="/my-jobs"
          className="group rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-colors hover:border-primary/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Running projects</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <Activity className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {data.projectSummary.running}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>{data.projectSummary.open} open postings</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </div>
        </Link>

        <button
          type="button"
          onClick={() => {
            const el = document.getElementById("proposals-section");
            el?.scrollIntoView({ behavior: "smooth" });
          }}
          className="group rounded-2xl border border-border/80 bg-card p-5 text-left shadow-xs transition-colors hover:border-primary/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Candidate responses</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <UsersRound className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {data.proposals.length + data.hireRequests.length}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {data.proposals.length} bids · {data.hireRequests.length} hire invites
            </span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </div>
        </button>

        <Link
          href="/earnings"
          className="group rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-colors hover:border-primary/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Spent this month</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground tabular-nums">
            ₹{(data.spent ?? 0).toLocaleString("en-IN")}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>{data.projectSummary.total} total job posts</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </div>
        </Link>
      </section>

      {/* Main 2-Column Workspace */}
      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_340px] items-start">
        {/* Left Column: Job Postings & Proposals */}
        <div className="space-y-6">
          {/* Job Postings Card */}
          <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
              <div className="flex items-center gap-3">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
                  <BriefcaseBusiness className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-base font-bold tracking-tight text-foreground">
                      Your Job Postings
                    </h2>
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
                      {data.jobs.length}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Monitor bids and manage your active job requirements.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Button asChild size="sm" variant="outline" className="hidden sm:inline-flex h-8 text-xs">
                  <Link href="/post-job">
                    <Plus className="mr-1 h-3.5 w-3.5" /> Post Job
                  </Link>
                </Button>
                <Link
                  href="/my-jobs"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <div className="mt-4 divide-y divide-border/60">
              {data.jobs.slice(0, 4).map((job) => {
                const statusMeta = getJobStatusBadge(job.status);
                return (
                  <Link
                    key={job.id}
                    href={`/job/${job.jobToken ?? job.id}`}
                    className="group flex flex-col gap-3 py-3.5 first:pt-1 last:pb-1 transition-colors hover:bg-muted/30 -mx-2 px-2 rounded-xl sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                          {capitalizeFirst(job.title)}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.classes}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotColor}`} />
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Tag className="h-3 w-3" />
                          {capitalizeWords(job.category)}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Bookmark className="h-3 w-3" />
                          {job._count.favoriteJobs} saved
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {new Date(job.createdAt).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="sm:text-right">
                        <p className="text-[11px] text-muted-foreground">Budget</p>
                        <p className="font-display text-sm font-bold text-foreground tabular-nums">
                          {formatBudget(job)}
                        </p>
                      </div>
                      <span className="inline-flex items-center rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                        Manage
                        <ArrowRight className="ml-1 h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}

              {!data.jobs.length && (
                <div className="pt-2">
                  <Empty
                    icon={BriefcaseBusiness}
                    title="No job postings yet"
                    text="Post your first job requirement to receive bids from professionals."
                    href="/post-job"
                    label="Create a job posting"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Proposals & Hire Requests */}
          <div
            id="proposals-section"
            className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs sm:p-6"
          >
            <div className="flex flex-col gap-3 border-b border-border/60 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold tracking-tight text-foreground">
                    {activeTab === "proposals" ? "Recent Proposals" : "Sent Hire Requests"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {activeTab === "proposals"
                      ? "Review pricing, timelines, and incoming quotes."
                      : "Direct invitations sent to professionals."}
                  </p>
                </div>
              </div>

              <div className="inline-flex rounded-lg border border-border/80 bg-muted/50 p-0.5 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setActiveTab("proposals")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    activeTab === "proposals"
                      ? "bg-card text-primary shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <FileText className="h-3 w-3" />
                  Proposals
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                      activeTab === "proposals"
                        ? "bg-primary/10 text-primary font-bold"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {data.proposals.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("hireRequests")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    activeTab === "hireRequests"
                      ? "bg-card text-primary shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Send className="h-3 w-3" />
                  Hire Requests
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                      activeTab === "hireRequests"
                        ? "bg-primary/10 text-primary font-bold"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {data.hireRequests.length}
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {activeTab === "proposals"
                ? data.proposals.slice(0, 4).map((proposal) => {
                    const name = capitalizeWords(
                      proposal.professionalName?.trim() || "Professional",
                    );
                    const proInitials = name
                      .split(" ")
                      .map((p) => p.charAt(0))
                      .join("")
                      .slice(0, 2)
                      .toUpperCase();

                    return (
                      <Link
                        key={proposal.id}
                        href={`/job/${proposal.jobToken ?? proposal.jobId}`}
                        className="group flex flex-col gap-1.5 rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs font-bold font-display text-primary">
                              {proInitials}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                                {name}
                              </p>
                              <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <Clock3 className="h-3 w-3" />
                                Est. {proposal.duration}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0 flex items-center gap-2">
                            <div>
                              <p className="font-display text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                ₹{proposal.bidAmount.toLocaleString("en-IN")}
                              </p>
                              <span className="text-[10px] text-muted-foreground block">Quote</span>
                            </div>
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                          </div>
                        </div>

                        {proposal.coverLetter && (
                          <p className="line-clamp-1 text-xs text-muted-foreground pl-2.5 border-l-2 border-primary/30 mt-0.5">
                            &ldquo;{capitalizeFirst(proposal.coverLetter)}&rdquo;
                          </p>
                        )}
                      </Link>
                    );
                  })
                : data.hireRequests.slice(0, 4).map((hireRequest) => {
                    const name = capitalizeWords(
                      hireRequest.professionalName?.trim() || "Professional",
                    );
                    const proInitials = name
                      .split(" ")
                      .map((p) => p.charAt(0))
                      .join("")
                      .slice(0, 2)
                      .toUpperCase();

                    return (
                      <Link
                        key={hireRequest.id}
                        href={`/job/${hireRequest.jobToken ?? hireRequest.jobId}`}
                        className="group flex flex-col gap-1.5 rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs font-bold font-display text-primary">
                              {proInitials}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                                  {name}
                                </p>
                                <span
                                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                                    hireRequest.status === "PENDING"
                                      ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                                      : hireRequest.status === "ACCEPTED"
                                        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                                        : "bg-destructive/10 text-destructive border border-destructive/20"
                                  }`}
                                >
                                  {hireRequest.status === "PENDING" ? "Awaiting" : hireRequest.status}
                                </span>
                              </div>
                              <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <Clock3 className="h-3 w-3" />
                                {hireRequest.duration}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0 flex items-center gap-2">
                            <div>
                              <p className="font-display text-sm font-bold text-foreground tabular-nums">
                                ₹{hireRequest.bidAmount.toLocaleString("en-IN")}
                              </p>
                              <span className="text-[10px] text-muted-foreground block">
                                Sent Offer
                              </span>
                            </div>
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                          </div>
                        </div>

                        {hireRequest.coverLetter && (
                          <p className="line-clamp-1 text-xs text-muted-foreground pl-2.5 border-l-2 border-primary/30 mt-0.5">
                            &ldquo;{capitalizeFirst(hireRequest.coverLetter)}&rdquo;
                          </p>
                        )}
                      </Link>
                    );
                  })}

              {activeTab === "proposals" && !data.proposals.length && (
                <Empty
                  icon={FileText}
                  title="No proposals received yet"
                  text="When professionals submit proposals to your open postings, their bids and timelines will appear here."
                  href="/discover"
                  label="Invite professionals directly"
                />
              )}

              {activeTab === "hireRequests" && !data.hireRequests.length && (
                <Empty
                  icon={Send}
                  title="No sent hire requests"
                  text="Explore specialists and invite them directly to collaborate on your projects."
                  href="/discover"
                  label="Browse professionals"
                />
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Quick Shortcuts, Activity Feed & Talent Discovery */}
        <div className="space-y-6">
          {/* Quick Shortcuts */}
          <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs">
            <h2 className="font-display text-base font-bold tracking-tight">Quick Shortcuts</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Frequently used client tools and pages.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Link
                href="/post-job"
                className="group flex flex-col gap-2 rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Plus className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">Post a Job</p>
                  <p className="text-[11px] text-muted-foreground">Hire experts</p>
                </div>
              </Link>

              <Link
                href="/discover"
                className="group flex flex-col gap-2 rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  <Search className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">Find Talent</p>
                  <p className="text-[11px] text-muted-foreground">Explore profiles</p>
                </div>
              </Link>

              <Link
                href="/earnings"
                className="group flex flex-col gap-2 rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <CreditCard className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">Wallet</p>
                  <p className="text-[11px] text-muted-foreground">Deposit &amp; dues</p>
                </div>
              </Link>

              <Link
                href="/my-jobs"
                className="group flex flex-col gap-2 rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  <Activity className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">My Postings</p>
                  <p className="text-[11px] text-muted-foreground">Track jobs</p>
                </div>
              </Link>
            </div>
          </div>

          {/* Activity Stream */}
          <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
                  <BellRing className="h-4 w-4" />
                </div>
                <h2 className="font-display text-base font-bold tracking-tight">Recent Activity</h2>
              </div>
              <Link
                href="/notifications"
                className="text-xs font-semibold text-primary hover:underline"
              >
                View all
              </Link>
            </div>

            <div className="mt-3 space-y-1">
              {data.notifications.slice(0, 5).map((notification) => (
                <Link
                  key={notification.id}
                  href="/notifications"
                  className="group flex items-start gap-2.5 rounded-xl p-2 transition-colors hover:bg-muted/40"
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      notification.readAt ? "bg-muted-foreground/30" : "bg-primary"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold leading-snug text-foreground group-hover:text-primary transition-colors">
                      {capitalizeFirst(notification.title)}
                    </p>
                    {notification.description && (
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                        {capitalizeFirst(notification.description)}
                      </p>
                    )}
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {new Date(notification.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </Link>
              ))}

              {!data.notifications.length && (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-muted-foreground/40" />
                  You’re all caught up — no new notifications.
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function Empty({
  icon: Icon,
  title,
  text,
  href,
  label,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  text: string;
  href: string;
  label: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 px-6 py-10 text-center">
      <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
        <Icon className="h-6 w-6" />
      </div>
      <h4 className="font-semibold text-sm text-foreground">{title}</h4>
      <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">{text}</p>
      <Link
        href={href}
        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary/10 px-4 py-2 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition-all"
      >
        {label} <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
