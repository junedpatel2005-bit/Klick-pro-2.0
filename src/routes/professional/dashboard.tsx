"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePersistedTab } from "@/lib/use-persisted-tab";
import { fetchPortalNotifications } from "@/lib/notifications-client";
import { Button } from "@/components/ui/button";
import { DashboardSkeleton } from "@/components/LoadingSkeleton";
import { DashboardReminderBanner } from "@/components/DashboardReminderBanner";
import { capitalizeFirst, capitalizeWords, formatReadableLabel } from "@/lib/utils";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  BellRing,
  BriefcaseBusiness,
  Calendar,
  CheckCircle2,
  Clock3,
  CreditCard,
  FileText,
  MapPin,
  Pencil,
  Search,
  Send,
  Star,
  UserRound,
  Wallet,
} from "lucide-react";

type RequestItem = {
  id: number;
  jobId?: number;
  jobToken?: string | null;
  jobTitle: string | null;
  clientName: string | null;
  bidAmount: number;
  duration: string;
  coverLetter?: string | null;
  status?: string;
};

type DashboardData = {
  professional: {
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    phoneVerifiedAt?: string | null;
    professionalCategory: string | null;
    professionalCity: string | null;
    professionalLatitude?: number | null;
    professionalLongitude?: number | null;
    averageRating: number;
    reviewCount: number;
    isVerified: boolean;
    availabilityStatus: string;
    experienceYears: number | null;
  } | null;
  openJobs?: { id: number }[];
  proposals: RequestItem[];
  offers?: RequestItem[];
  activeProjects: {
    id: number;
    projectToken?: string;
    jobId?: number;
    jobTitle: string | null;
    clientName: string | null;
    status: string;
    acceptedAt: string;
    budget?: number | null;
    timingType?: string;
    progress?: number;
  }[];
  completedProjects: { id: number }[];
};

type WalletSummary = {
  available: number;
  reserved: number;
  total: number;
};

type Notification = {
  id: number;
  title: string;
  description: string | null;
  createdAt: string;
  readAt: string | null;
};

function getProjectStatusBadge(status: string) {
  switch (status.toUpperCase()) {
    case "IN_PROGRESS":
    case "ACTIVE":
      return {
        label: "In Progress",
        classes: "border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
        dotColor: "bg-indigo-500",
      };
    case "REVISION_REQUESTED":
      return {
        label: "Revision Requested",
        classes: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
        dotColor: "bg-amber-500",
      };
    case "SUBMITTED":
    case "UNDER_REVIEW":
      return {
        label: "Under Review",
        classes: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
        dotColor: "bg-sky-500",
      };
    case "COMPLETED":
      return {
        label: "Completed",
        classes: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        dotColor: "bg-emerald-500",
      };
    default:
      return {
        label: formatReadableLabel(status),
        classes: "border-border bg-muted text-muted-foreground",
        dotColor: "bg-muted-foreground",
      };
  }
}

export default function ProfessionalDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [activeTab, setActiveTab] = usePersistedTab<"proposals" | "invites">(
    ["proposals", "invites"] as const,
    "proposals",
  );
  const [setupReminderDismissed, setSetupReminderDismissed] = useState(false);
  const [phoneReminderDismissed, setPhoneReminderDismissed] = useState(false);

  const inFlightRef = useRef(false);
  const lastLoadedRef = useRef(0);

  const loadData = useCallback((force = false) => {
    const now = Date.now();
    if (!force && inFlightRef.current) return;
    if (!force && now - lastLoadedRef.current < 600) return;
    inFlightRef.current = true;

    void fetch("/api/v1/portal/professional-jobs", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return response.json() as Promise<DashboardData>;
      })
      .then((res) => {
        setData(res);
        setError(null);
        lastLoadedRef.current = Date.now();
      })
      .catch(() => setError("Unable to load your professional dashboard."))
      .finally(() => {
        inFlightRef.current = false;
      });

    void fetch("/api/v1/wallet", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((res: WalletSummary | null) => {
        if (res && typeof res.available === "number") {
          setWallet(res);
        }
      })
      .catch(() => {
        /* ignore non-critical wallet preload error */
      });

    void fetchPortalNotifications({ force })
      .then((items) => setNotifications(items as Notification[]))
      .catch(() => setNotifications([]));
  }, []);

  useEffect(() => {
    try {
      setSetupReminderDismissed(
        window.sessionStorage.getItem("klickpro-pro-setup-reminder-dismissed") === "1",
      );
      setPhoneReminderDismissed(
        window.localStorage.getItem("servio-pro-phone-reminder-dismissed") === "1",
      );
    } catch {
      // ignore storage access errors
    }
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onUpdate = () => loadData(true);
    window.addEventListener("servio:notification", onUpdate);
    window.addEventListener("servio:project-update", onUpdate);
    window.addEventListener("servio:proposal", onUpdate);

    return () => {
      window.removeEventListener("servio:notification", onUpdate);
      window.removeEventListener("servio:project-update", onUpdate);
      window.removeEventListener("servio:proposal", onUpdate);
    };
  }, [loadData]);

  const offers = useMemo(() => data?.offers ?? [], [data]);
  const stats = useMemo(
    () => ({
      requests: data?.proposals.length ?? 0,
      invites: offers.length,
      openJobs: data?.openJobs?.length ?? 0,
      active: data?.activeProjects.length ?? 0,
      completed: data?.completedProjects.length ?? 0,
      rating:
        (data?.professional?.reviewCount ?? 0) > 0 ? (data?.professional?.averageRating ?? 0) : 0,
    }),
    [data, offers.length],
  );

  if (error) {
    return (
      <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-6 text-sm text-destructive">
        {error}
      </div>
    );
  }

  if (!data || !data.professional) {
    return <DashboardSkeleton />;
  }

  const professional = data.professional;
  const fullName = capitalizeWords(`${professional.firstName} ${professional.lastName}`.trim());
  const firstInitial = (professional.firstName || "P").charAt(0).toUpperCase();
  const lastInitial = (professional.lastName || "").charAt(0).toUpperCase();
  const initials = (firstInitial + lastInitial).toUpperCase();
  const availability = formatReadableLabel(professional.availabilityStatus || "available");
  const normalizedAvailability = (professional.availabilityStatus || "available").toLowerCase();
  const availabilityDotClass =
    normalizedAvailability === "unavailable"
      ? "bg-rose-400"
      : normalizedAvailability === "busy"
        ? "bg-amber-400"
        : "bg-emerald-400";
  const availableBalance = wallet?.available ?? 0;
  const reservedBalance = wallet?.reserved ?? 0;
  const activeList = activeTab === "proposals" ? data.proposals : offers;
  const isProfileSetupComplete = Boolean(
    professional.professionalCategory &&
      professional.professionalLatitude != null &&
      professional.professionalLongitude != null,
  );

  return (
    <div className="space-y-6">
      {/* Profile Setup / Phone Reminder Notice */}
      {!isProfileSetupComplete && !setupReminderDismissed ? (
        <DashboardReminderBanner
          title="Your profile setup is remaining"
          description={
            professional.phoneVerifiedAt
              ? "Complete your service category and service area so clients can discover and hire you."
              : "Complete your service category, service area, and phone verification so clients can discover and hire you."
          }
          actionHref="/professional/setup?from=dashboard"
          actionLabel="Complete profile"
          dismissLabel="Dismiss profile setup reminder"
          onDismiss={() => {
            try {
              window.sessionStorage.setItem("klickpro-pro-setup-reminder-dismissed", "1");
            } catch {
              // ignore storage access errors
            }
            setSetupReminderDismissed(true);
          }}
        />
      ) : !professional.phoneVerifiedAt && !phoneReminderDismissed ? (
        <DashboardReminderBanner
          title="Your phone number is not verified"
          description="Verify your phone number from your profile to receive instant job invites and payout alerts."
          actionHref="/professional/setup?from=dashboard"
          actionLabel="Verify phone"
          dismissLabel="Dismiss phone verification reminder"
          onDismiss={() => {
            try {
              window.localStorage.setItem("servio-pro-phone-reminder-dismissed", "1");
            } catch {
              // ignore storage access errors
            }
            setPhoneReminderDismissed(true);
          }}
        />
      ) : null}

      {/* Workspace Header */}
      <section className="rounded-2xl border border-border/80 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 p-6 text-white shadow-xs">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-white/10 ring-1 ring-white/20">
              {professional.avatarUrl ? (
                <img
                  src={professional.avatarUrl}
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
                  <span className={`h-1.5 w-1.5 rounded-full ${availabilityDotClass}`} />
                  {capitalizeWords(availability)}
                </span>
                {professional.isVerified && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-sky-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200">
                    <BadgeCheck className="h-3 w-3 text-sky-300" />
                    Verified
                  </span>
                )}
                {stats.rating > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 tabular-nums">
                    <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                    {stats.rating.toFixed(1)}
                  </span>
                )}
              </div>

              <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Good to see you,{" "}
                <span className="capitalize">{capitalizeWords(professional.firstName)}</span>
              </h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-white/75">
                <span>{capitalizeWords(professional.professionalCategory) || "Professional"}</span>
                {professional.professionalCity && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {capitalizeWords(professional.professionalCity)}
                    </span>
                  </>
                )}
                {professional.experienceYears != null && (
                  <>
                    <span>·</span>
                    <span>{professional.experienceYears} yrs experience</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              asChild
              className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold"
            >
              <Link href="/professional/my-jobs">
                <Search className="mr-1.5 h-4 w-4" />
                Find Jobs
              </Link>
            </Button>

            <Button
              asChild
              variant="outline"
              className="border-white/20 bg-white/10 text-white hover:bg-white/20"
            >
              <Link href="/professional/running-projects">
                <BriefcaseBusiness className="mr-1.5 h-4 w-4" />
                Active Projects
              </Link>
            </Button>

            <Button
              asChild
              variant="outline"
              className="border-white/20 bg-white/10 text-white hover:bg-white/20"
            >
              <Link href="/earnings">
                <Wallet className="mr-1.5 h-4 w-4" />
                Earnings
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
            <span className="text-xs font-medium text-muted-foreground">Available balance</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground tabular-nums">
            ₹{availableBalance.toLocaleString("en-IN")}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              {reservedBalance > 0
                ? `₹${reservedBalance.toLocaleString("en-IN")} in payout review`
                : availableBalance > 0
                  ? "Ready to withdraw"
                  : "Complete milestones to earn"}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </div>
        </Link>

        <Link
          href="/professional/running-projects"
          className="group rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-colors hover:border-primary/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Active projects</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <Activity className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {stats.active}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>{stats.completed} completed projects</span>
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
            <span className="text-xs font-medium text-muted-foreground">Proposals &amp; invites</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <FileText className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {stats.requests + stats.invites}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {stats.invites} client invites · {stats.requests} proposals
            </span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </div>
        </button>

        <Link
          href="/professional/reviews"
          className="group rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-colors hover:border-primary/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Your rating</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
              <Star className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {stats.rating > 0 ? stats.rating.toFixed(1) : "New"}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {professional.reviewCount} client{" "}
              {professional.reviewCount === 1 ? "review" : "reviews"}
            </span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </div>
        </Link>
      </section>

      {/* Main 2-Column Workspace */}
      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_340px] items-start">
        {/* Left Column: Active Projects & Proposals/Invites */}
        <div className="space-y-6">
          {/* Active Projects Card */}
          <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
              <div className="flex items-center gap-3">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
                  <BriefcaseBusiness className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-base font-bold tracking-tight text-foreground">
                      Active Work
                    </h2>
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
                      {data.activeProjects.length}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Submit milestones and track live project progress.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="hidden sm:inline-flex h-8 text-xs"
                >
                  <Link href="/professional/my-jobs">
                    <Search className="mr-1 h-3.5 w-3.5" /> Find Jobs
                  </Link>
                </Button>
                <Link
                  href="/professional/running-projects"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <div className="mt-4 divide-y divide-border/60">
              {data.activeProjects.slice(0, 4).map((project) => {
                const statusMeta = getProjectStatusBadge(project.status);
                return (
                  <Link
                    key={project.id}
                    href={`/project/${project.projectToken ?? project.id}/tracking`}
                    className="group flex flex-col gap-3 py-3.5 first:pt-1 last:pb-1 transition-colors hover:bg-muted/30 -mx-2 px-2 rounded-xl sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                          {capitalizeFirst(project.jobTitle ?? "Marketplace Project")}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.classes}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotColor}`} />
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
                        <span>{capitalizeWords(project.clientName ?? "Client")}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          Started{" "}
                          {new Date(project.acceptedAt).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </span>
                        {typeof project.progress === "number" && (
                          <>
                            <span>·</span>
                            <span className="tabular-nums">{project.progress}% complete</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      {project.budget != null && (
                        <div className="sm:text-right">
                          <p className="text-[11px] text-muted-foreground">
                            {project.timingType === "HOURLY" ? "Rate" : "Budget"}
                          </p>
                          <p className="font-display text-sm font-bold text-foreground tabular-nums">
                            ₹{project.budget.toLocaleString("en-IN")}
                            {project.timingType === "HOURLY" ? "/hr" : ""}
                          </p>
                        </div>
                      )}
                      <span className="inline-flex items-center rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                        Open
                        <ArrowRight className="ml-1 h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}

              {!data.activeProjects.length && (
                <div className="pt-2">
                  <Empty
                    icon={BriefcaseBusiness}
                    title="No active work yet"
                    text="Apply to open client jobs or accept an invitation to start a project."
                    href="/professional/my-jobs"
                    label="Browse open jobs"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Proposals & Client Invites */}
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
                    {activeTab === "proposals" ? "Your Proposals" : "Client Invites"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {activeTab === "proposals"
                      ? "Track bids you submitted and client responses."
                      : "Direct hire invitations sent to you by clients."}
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
                  onClick={() => setActiveTab("invites")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    activeTab === "invites"
                      ? "bg-card text-primary shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Send className="h-3 w-3" />
                  Client Invites
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                      activeTab === "invites"
                        ? "bg-primary/10 text-primary font-bold"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {offers.length}
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {activeList.slice(0, 4).map((item) => {
                const clientDisplay = capitalizeWords(item.clientName?.trim() || "Client");
                const clientInitials = clientDisplay
                  .split(" ")
                  .map((p) => p.charAt(0))
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();
                const targetHref =
                  item.jobToken || item.jobId
                    ? `/job/${item.jobToken ?? item.jobId}`
                    : "/professional/my-jobs?tab=proposals";

                return (
                  <Link
                    key={item.id}
                    href={targetHref}
                    className="group flex flex-col gap-1.5 rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs font-bold font-display text-primary">
                          {clientInitials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                              {capitalizeFirst(item.jobTitle ?? "Client Job")}
                            </p>
                            {item.status && (
                              <span className="rounded-full border border-border/70 bg-muted/60 px-2 py-0.2 text-[10px] font-semibold text-muted-foreground">
                                {formatReadableLabel(item.status)}
                              </span>
                            )}
                          </div>
                          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span>{clientDisplay}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock3 className="h-3 w-3" />
                              {item.duration}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-2">
                        <div>
                          <p className="font-display text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            ₹{item.bidAmount.toLocaleString("en-IN")}
                          </p>
                          <span className="text-[10px] text-muted-foreground block">
                            {activeTab === "proposals" ? "Your quote" : "Offer"}
                          </span>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                      </div>
                    </div>

                    {item.coverLetter && (
                      <p className="line-clamp-1 text-xs text-muted-foreground pl-2.5 border-l-2 border-primary/30 mt-0.5">
                        &ldquo;{capitalizeFirst(item.coverLetter)}&rdquo;
                      </p>
                    )}
                  </Link>
                );
              })}

              {activeTab === "proposals" && !data.proposals.length && (
                <Empty
                  icon={FileText}
                  title="No proposals submitted yet"
                  text="Browse open client jobs matching your skills and submit a proposal."
                  href="/professional/my-jobs"
                  label="Browse open jobs"
                />
              )}

              {activeTab === "invites" && !offers.length && (
                <Empty
                  icon={Send}
                  title="No client invites yet"
                  text="Keep your profile, rates, and skills updated so clients can invite you directly."
                  href="/professional-profile?from=dashboard"
                  label="Update profile"
                />
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Quick Shortcuts & Activity Stream */}
        <div className="space-y-6">
          {/* Quick Shortcuts */}
          <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs">
            <h2 className="font-display text-base font-bold tracking-tight">Quick Shortcuts</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Frequently used professional tools and pages.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Link
                href="/professional/my-jobs"
                className="group flex flex-col gap-2 rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Search className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">Find Jobs</p>
                  <p className="text-[11px] text-muted-foreground">
                    {stats.openJobs > 0 ? `${stats.openJobs} open near you` : "Browse postings"}
                  </p>
                </div>
              </Link>

              <Link
                href="/professional/running-projects"
                className="group flex flex-col gap-2 rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  <Activity className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">Active Projects</p>
                  <p className="text-[11px] text-muted-foreground">Track milestones</p>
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
                  <p className="text-xs font-semibold text-foreground">Earnings</p>
                  <p className="text-[11px] text-muted-foreground">Wallet &amp; payouts</p>
                </div>
              </Link>

              <Link
                href="/professional-profile?from=dashboard"
                className="group flex flex-col gap-2 rounded-xl border border-border/70 bg-background/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  <UserRound className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">My Profile</p>
                  <p className="text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Pencil className="h-2.5 w-2.5" />
                      Edit details
                    </span>
                  </p>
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
              {notifications.slice(0, 5).map((notification) => (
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

              {!notifications.length && (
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
