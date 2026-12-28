"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Suspense, useEffect, useMemo, useState } from "react";
import { BadgeCheck, MapPin, Star, Sparkles, Heart, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { PageActionLoading } from "@/components/PageActionLoading";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { PublicProfessionalProfile } from "@/lib/types/marketplace";
import { MAX_HIRE_REQUEST_BUDGET } from "@/lib/constants/hiring";
import { capitalizeWords, capitalizeFirst } from "@/lib/utils";
import { PaginationControl } from "@/components/ui/pagination-control";

type ClientJob = {
  id: number;
  title: string | null;
  status: "DRAFT" | "OPEN" | "CLOSED" | "RUNNING" | "EXPIRED";
  projectId?: number | null;
  deadline?: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  hourlyRate: number | null;
  timingType: string;
};

const ProfessionalLocationMap = dynamic(() => import("@/components/ProfessionalLocationMap"), {
  ssr: false,
});

const formatCurrency = (value: number | null) =>
  value == null ? "Not set" : `₹${value.toLocaleString("en-IN")}`;

const jobLabel = (job: ClientJob) =>
  `${job.title ?? "Untitled Job"} · ${job.timingType === "HOURLY" ? `${formatCurrency(job.hourlyRate)}/hr` : `${formatCurrency(job.budgetMin)} – ${formatCurrency(job.budgetMax)}`}`;

function ProProfileContent() {
  const router = useRouter();
  const { proId } = useParams<{ proId: string }>();
  const searchParams = useSearchParams();
  const requestedJobId = Number(searchParams.get("jobId"));
  const [professional, setProfessional] = useState<PublicProfessionalProfile | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [isSaved, setIsSaved] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [jobs, setJobs] = useState<ClientJob[]>([]);
  const [jobsStatus, setJobsStatus] = useState<
    "loading" | "ready" | "signed_out" | "forbidden" | "error"
  >("loading");
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [bidAmount, setBidAmount] = useState("");
  const [duration, setDuration] = useState("1 week");
  const [coverLetter, setCoverLetter] = useState("");
  const [hireStep, setHireStep] = useState<1 | 2 | 3>(1);
  const [requestStatus, setRequestStatus] = useState<"idle" | "loading" | "success" | "error">(
    "idle",
  );
  const [requestMessage, setRequestMessage] = useState<string | null>(null);

  const PAGE_SIZE = 12;
  const [reviewPage, setReviewPage] = useState(1);
  const paginatedReviews = useMemo(() => {
    if (!professional?.reviewsList) return [];
    const start = (reviewPage - 1) * PAGE_SIZE;
    return professional.reviewsList.slice(start, start + PAGE_SIZE);
  }, [professional?.reviewsList, reviewPage]);

  useEffect(() => {
    const numericId = Number(professional?.id ?? proId);
    if (!Number.isSafeInteger(numericId) || numericId <= 0) return;
    async function checkSaved() {
      try {
        const res = await fetch("/api/client/saved-professionals");
        if (res.ok) {
          const data = (await res.json()) as { savedIds?: number[] };
          if (Array.isArray(data.savedIds) && data.savedIds.includes(numericId)) {
            setIsSaved(true);
          }
        }
      } catch {
        // Silently ignore if not signed in as client
      }
    }
    void checkSaved();
  }, [professional?.id, proId]);

  const handleToggleSave = async () => {
    const targetId = Number(professional?.id ?? proId);
    if (!Number.isSafeInteger(targetId) || targetId <= 0) return;

    const nextSaved = !isSaved;
    setIsSaved(nextSaved);

    try {
      const res = await fetch(`/api/client/saved-professionals/${targetId}`, {
        method: nextSaved ? "POST" : "DELETE",
      });

      if (!res.ok) {
        setIsSaved(!nextSaved);
        if (res.status === 401) {
          toast.error("Please sign in as a client to save professionals.", {
            action: {
              label: "Sign in",
              onClick: () =>
                router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`),
            },
          });
        } else {
          toast.error("Unable to update saved professional.");
        }
        return;
      }

      toast.success(
        nextSaved ? "Professional saved to favorites!" : "Professional removed from saved.",
      );
    } catch {
      setIsSaved(!nextSaved);
      toast.error("Network error. Please try again.");
    }
  };

  useEffect(() => {
    void fetch(`/api/v1/marketplace/professional-detail?id=${encodeURIComponent(proId)}`)
      .then(async (response) => {
        if (response.status === 404) return setStatus("missing");
        if (!response.ok) throw new Error("Unable to load professional");
        setProfessional((await response.json()) as PublicProfessionalProfile);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }, [proId]);

  useEffect(() => {
    async function loadJobs() {
      setJobsStatus("loading");
      try {
        const response = await fetch("/api/v1/client/jobs");
        if (response.status === 401) {
          setJobs([]);
          setJobsStatus("signed_out");
          return;
        }
        if (response.status === 403) {
          setJobs([]);
          setJobsStatus("forbidden");
          return;
        }
        if (!response.ok) throw new Error("Unable to load jobs");
        const data = (await response.json()) as { jobs: ClientJob[] };
        setJobs(data.jobs);
        if (Number.isSafeInteger(requestedJobId) && requestedJobId > 0) {
          const requestedJob = data.jobs.find((job) => job.id === requestedJobId);
          if (requestedJob?.status === "OPEN") setSelectedJobId(requestedJob.id);
        }
        setJobsStatus("ready");
      } catch {
        setJobsStatus("error");
      }
    }
    void loadJobs();
  }, [requestedJobId]);

  const openJobs = useMemo(() => {
    const startOfTodayUtc = new Date();
    startOfTodayUtc.setUTCHours(0, 0, 0, 0);
    return jobs.filter((job) => {
      if (job.status !== "OPEN" || job.projectId) return false;
      if (job.deadline && new Date(job.deadline) < startOfTodayUtc) return false;
      return true;
    });
  }, [jobs]);
  const selectedJob = openJobs.find((job: ClientJob) => job.id === selectedJobId) ?? null;
  const isHourlyJob = selectedJob?.timingType === "HOURLY";
  const jobBudgetMin = selectedJob && !isHourlyJob ? selectedJob.budgetMin : null;
  const jobBudgetMax = selectedJob && !isHourlyJob ? selectedJob.budgetMax : null;
  // Fixed-price jobs default to the midpoint of the posted range; hourly jobs use the posted rate.
  const defaultBid = isHourlyJob
    ? (selectedJob?.hourlyRate ?? null)
    : jobBudgetMin !== null && jobBudgetMax !== null
      ? Math.round((jobBudgetMin + jobBudgetMax) / 2)
      : null;
  const bidMin = !isHourlyJob && jobBudgetMin !== null ? jobBudgetMin : 1;
  const bidMax = !isHourlyJob && jobBudgetMax !== null ? jobBudgetMax : MAX_HIRE_REQUEST_BUDGET;

  useEffect(() => {
    setBidAmount(defaultBid !== null ? String(defaultBid) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedJobId]);

  const canSubmitRequest =
    selectedJob !== null &&
    selectedJob.status === "OPEN" &&
    !selectedJob.projectId &&
    Number.isFinite(Number(bidAmount)) &&
    Number(bidAmount) >= bidMin &&
    Number(bidAmount) <= bidMax &&
    requestStatus !== "loading";

  async function submitRequest() {
    if (!selectedJob) {
      setRequestMessage("Choose a job to request this professional.");
      setRequestStatus("error");
      return;
    }
    const parsedBid = Number(bidAmount);
    if (!Number.isFinite(parsedBid) || parsedBid < bidMin || parsedBid > bidMax) {
      setRequestMessage(
        `Enter a bid amount between ₹${bidMin.toLocaleString()} and ₹${bidMax.toLocaleString()}.`,
      );
      setRequestStatus("error");
      return;
    }
    setRequestStatus("loading");
    setRequestMessage(null);
    try {
      const response = await fetch("/api/v1/client/project-requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jobId: selectedJob.id,
          professionalId: Number(professional?.id ?? proId),
          bidAmount: Math.round(parsedBid),
          duration,
          coverLetter,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setRequestStatus("error");
        setRequestMessage(data.error || "Unable to send the hire request.");
        return;
      }
      setDialogOpen(false);
      setHireStep(1);
      setSelectedJobId(null);
      setBidAmount("");
      setDuration("1 week");
      setCoverLetter("");
      setRequestStatus("idle");
      setRequestMessage(null);
      toast.success("Your hire request was sent successfully.");
    } catch {
      setRequestStatus("error");
      setRequestMessage("Unable to send the hire request right now.");
    }
  }

  if (status === "loading")
    return (
      <AppShell>
        <div className="h-96 animate-pulse rounded-2xl bg-muted" />
      </AppShell>
    );
  if (status === "missing")
    return (
      <AppShell>
        <p className="rounded-xl border border-border bg-card p-6 text-muted-foreground">
          This professional is unavailable.
        </p>
      </AppShell>
    );
  if (status === "error" || !professional)
    return (
      <AppShell>
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-destructive">
          The profile could not be loaded. Please try again.
        </p>
      </AppShell>
    );
  const reviewCount = professional.reviewsList?.length ?? professional.reviews ?? 0;

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Profile Header Card */}
        <article className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-xs">
          {/* Dark Slate-Indigo Header with White Text */}
          <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 px-6 py-6 text-white sm:px-8 sm:py-7">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4 sm:gap-5">
                <div className="h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-2xl bg-white/10 p-1 ring-1 ring-white/20">
                  {professional.avatar ? (
                    <img
                      src={professional.avatar}
                      alt={professional.name}
                      className="h-full w-full rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center rounded-xl bg-white/15 text-2xl sm:text-3xl font-bold font-display text-white">
                      {professional.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                      {capitalizeWords(professional.name)}
                    </h1>
                    {professional.verified && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                        <BadgeCheck className="h-3.5 w-3.5 text-emerald-300" />
                        Verified
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm sm:text-base font-medium text-slate-300">
                    {capitalizeWords(professional.title)}
                  </p>
                </div>
              </div>

              {professional.verified && (
                <div className="self-start sm:self-center inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/95">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>Verified Professional Partner</span>
                </div>
              )}
            </div>
          </div>

          {/* Action & Metadata Bar */}
          <div className="flex flex-col gap-4 px-6 py-4 sm:px-8 lg:flex-row lg:items-center lg:justify-between">
            {/* Metadata Strip */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                <span>{reviewCount > 0 ? professional.rating.toFixed(1) : "0.0"}</span>
                <span className="font-normal opacity-80">
                  ({reviewCount} {reviewCount === 1 ? "review" : "reviews"})
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 font-medium text-foreground">
                <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                <span>{professional.location ? capitalizeWords(professional.location) : "Remote"}</span>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-800 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {capitalizeWords(professional.availability.replaceAll("_", " "))}
              </span>

              {professional.workMode ? (
                <span className="inline-flex items-center rounded-lg border border-border bg-muted/40 px-2.5 py-1 font-medium text-foreground">
                  {capitalizeWords(professional.workMode.replaceAll("_", " "))}
                </span>
              ) : null}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Dialog
                open={dialogOpen}
                onOpenChange={(open) => {
                  if (!open && requestStatus === "loading") return;
                  setDialogOpen(open);
                  if (!open) {
                    setRequestMessage(null);
                    setRequestStatus("idle");
                  }
                }}
              >
                <DialogTrigger asChild>
                  <Button className="w-full sm:w-auto gap-2 font-semibold">
                    <Sparkles className="h-4 w-4" />
                    Hire {capitalizeWords(professional.name.split(" ")[0] ?? professional.name)}
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-2xl">
                  <DialogHeader>
                    <DialogTitle>Hire {professional.name}</DialogTitle>
                    <DialogDescription>
                      Confirm the job, agree on budget and timeline, then review your request.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-medium">
                    {["Job details", "Budget & timeline", "Review"].map((label, index) => (
                      <div
                        key={label}
                        className={`rounded-lg px-3 py-2 text-center ${hireStep === index + 1 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                      >
                        {index + 1}. {label}
                      </div>
                    ))}
                  </div>
                  <div className="space-y-4 pt-2">
                    {jobsStatus === "loading" && (
                      <p className="text-sm text-muted-foreground">Loading your jobs...</p>
                    )}
                    {jobsStatus === "signed_out" && (
                      <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm space-y-3">
                        <p className="font-semibold text-foreground">
                          Sign in as a client to send a hire request
                        </p>
                        <p className="text-xs text-muted-foreground">
                          You need a client account to select a job and hire{" "}
                          {capitalizeWords(professional?.name ?? "this professional")}.
                        </p>
                        <Button asChild size="sm">
                          <Link
                            href={`/login?next=${encodeURIComponent(`/pro/${proId}`)}`}
                          >
                            Sign in to hire
                          </Link>
                        </Button>
                      </div>
                    )}
                    {jobsStatus === "forbidden" && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-800 space-y-1">
                        <p className="font-semibold text-sm">Client account required</p>
                        <p>Switch to a client account to send a direct hire request.</p>
                      </div>
                    )}
                    {jobsStatus === "error" && (
                      <p className="text-sm text-destructive">
                        Your jobs could not be loaded. Sign in and reload the page.
                      </p>
                    )}
                    {jobsStatus === "ready" && (
                      <div className="space-y-4">
                        {hireStep === 1 && (
                          <div>
                            <Label htmlFor="selectedJob">Select your job</Label>
                            {openJobs.length === 0 ? (
                              <div className="mt-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300 space-y-2">
                                <p className="font-semibold text-sm">No open jobs available</p>
                                <p>
                                  All your posted jobs are already in progress, completed, or
                                  closed. You can only hire professionals for active, open jobs.
                                </p>
                                <Button asChild size="sm" className="mt-2">
                                  <Link href="/post-job">Post a new job</Link>
                                </Button>
                              </div>
                            ) : (
                              <Select
                                value={selectedJobId?.toString() ?? ""}
                                onValueChange={(value) => setSelectedJobId(Number(value))}
                              >
                                <SelectTrigger id="selectedJob" className="mt-2">
                                  <SelectValue placeholder="Choose a job" />
                                </SelectTrigger>
                                <SelectContent
                                  position="popper"
                                  side="bottom"
                                  sideOffset={4}
                                  className="z-[9999] max-h-60"
                                >
                                  {openJobs.map((job: ClientJob) => (
                                    <SelectItem key={job.id} value={job.id.toString()}>
                                      {jobLabel(job)}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                          </div>
                        )}
                        {hireStep === 1 && selectedJob && (
                          <div className="rounded-2xl border border-border bg-muted p-4">
                            <p className="text-sm font-medium text-foreground">Selected job</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {selectedJob.title ?? "Untitled Job"}
                            </p>
                            <p className="mt-2 text-sm">
                              {selectedJob.timingType === "HOURLY"
                                ? `${formatCurrency(selectedJob.hourlyRate)}/hr`
                                : `${formatCurrency(selectedJob.budgetMin)} – ${formatCurrency(selectedJob.budgetMax)}`}
                            </p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              Status: {selectedJob.status}
                            </p>
                          </div>
                        )}
                        {hireStep === 2 && (
                          <div>
                            <Label htmlFor="bidAmount">
                              {isHourlyJob ? "Your hourly rate" : "Your budget"}
                            </Label>
                            <Input
                              id="bidAmount"
                              type="number"
                              min={bidMin}
                              max={bidMax}
                              step="1"
                              value={bidAmount}
                              onChange={(event) => setBidAmount(event.target.value)}
                              placeholder={
                                isHourlyJob
                                  ? "Enter your proposed hourly rate"
                                  : "Enter your proposed bid"
                              }
                              className="mt-2"
                            />
                            <p className="mt-2 text-xs text-muted-foreground">
                              {isHourlyJob && selectedJob?.hourlyRate !== null
                                ? `This job's rate: ₹${selectedJob?.hourlyRate?.toLocaleString()}/hr. We've pre-filled it for you.`
                                : jobBudgetMin !== null && jobBudgetMax !== null
                                  ? `This job's budget: ₹${jobBudgetMin.toLocaleString()} – ₹${jobBudgetMax.toLocaleString()}. We've pre-filled the average.`
                                  : `Enter a bid amount up to ₹${bidMax.toLocaleString()}.`}
                            </p>
                          </div>
                        )}
                        {hireStep === 2 && (
                          <div>
                            <Label htmlFor="duration">Estimated duration</Label>
                            <Select value={duration} onValueChange={setDuration}>
                              <SelectTrigger id="duration" className="mt-2">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {["1 week", "2 weeks", "1 month", "2 months", "3+ months"].map(
                                  (option) => (
                                    <SelectItem key={option} value={option}>
                                      {option}
                                    </SelectItem>
                                  ),
                                )}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                        {hireStep === 2 && (
                          <div>
                            <Label htmlFor="coverLetter">Message to professional</Label>
                            <Textarea
                              id="coverLetter"
                              value={coverLetter}
                              onChange={(event) => setCoverLetter(event.target.value)}
                              placeholder="Briefly describe the work or requirements"
                              className="mt-2"
                              rows={4}
                            />
                          </div>
                        )}
                        {hireStep === 3 && selectedJob && (
                          <div className="space-y-3 rounded-2xl border border-border bg-muted/40 p-4 text-sm">
                            <p className="font-semibold">Confirm hire request</p>
                            <p>
                              <span className="text-muted-foreground">Job:</span>{" "}
                              {selectedJob.title ?? "Untitled Job"}
                            </p>
                            <p>
                              <span className="text-muted-foreground">Professional:</span>{" "}
                              {professional.name}
                            </p>
                            <p>
                              <span className="text-muted-foreground">
                                {isHourlyJob ? "Hourly rate:" : "Budget:"}
                              </span>{" "}
                              ₹{Number(bidAmount || 0).toLocaleString()}
                              {isHourlyJob ? "/hr" : ""}
                            </p>
                            <p>
                              <span className="text-muted-foreground">Timeline:</span> {duration}
                            </p>
                            {coverLetter && <p className="text-muted-foreground">{coverLetter}</p>}
                          </div>
                        )}
                        {requestMessage && (
                          <p
                            className={`text-sm ${
                              requestStatus === "success" ? "text-emerald-600" : "text-destructive"
                            }`}
                          >
                            {requestMessage}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <DialogFooter className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
                    <DialogClose asChild>
                      <Button variant="outline" disabled={requestStatus === "loading"}>
                        Cancel
                      </Button>
                    </DialogClose>
                    {hireStep > 1 && (
                      <Button
                        variant="outline"
                        disabled={requestStatus === "loading"}
                        onClick={() => setHireStep((step) => (step - 1) as 1 | 2)}
                      >
                        Back
                      </Button>
                    )}
                    {hireStep < 3 ? (
                      <Button
                        onClick={() => setHireStep((step) => (step + 1) as 2 | 3)}
                        disabled={
                          hireStep === 1
                            ? !selectedJob ||
                              selectedJob.status !== "OPEN" ||
                              Boolean(selectedJob.projectId)
                            : !bidAmount.trim() ||
                              Number(bidAmount) < bidMin ||
                              Number(bidAmount) > bidMax
                        }
                        className="w-full sm:w-auto"
                      >
                        Continue
                      </Button>
                    ) : (
                      <Button
                        onClick={submitRequest}
                        disabled={!canSubmitRequest}
                        className="w-full sm:w-auto"
                      >
                        {requestStatus === "loading" ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Sending…
                          </>
                        ) : (
                          "Send hire request"
                        )}
                      </Button>
                    )}
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <Button
                type="button"
                variant="outline"
                onClick={handleToggleSave}
                className={`w-full sm:w-auto gap-2 font-medium transition-colors ${
                  isSaved
                    ? "border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 hover:text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                    : "hover:border-rose-300 hover:text-rose-600"
                }`}
              >
                <Heart
                  className={`h-4 w-4 ${isSaved ? "fill-rose-500 text-rose-500" : ""}`}
                />
                <span>{isSaved ? "Saved" : "Save"}</span>
              </Button>
            </div>
          </div>
        </article>

      {/* Balanced 2-Column Body */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(330px,0.95fr)] items-start">
        {/* Left Main Column */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-border/80 bg-card p-6 shadow-xs">
            <h2 className="text-base font-semibold text-foreground">About</h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
              {professional.bio
                ? capitalizeFirst(professional.bio)
                : "This professional has not added an introduction yet."}
            </p>
          </section>

          <section className="rounded-2xl border border-border/80 bg-card p-6 shadow-xs">
            <h2 className="text-base font-semibold text-foreground">Skills</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {professional.skills.length ? (
                professional.skills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-lg border border-border/70 bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground"
                  >
                    {capitalizeWords(skill)}
                  </span>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">No skills published yet.</p>
              )}
            </div>
          </section>

          {professional.displayPoint && (
            <section className="rounded-2xl border border-border/80 bg-card p-6 shadow-xs">
              <h2 className="text-base font-semibold text-foreground">Location</h2>
              <div className="mt-3">
                <ProfessionalLocationMap point={professional.displayPoint} />
                <p className="mt-2 text-xs text-muted-foreground">
                  Approximate location — shown for privacy
                </p>
              </div>
            </section>
          )}
        </div>

        {/* Right Summary Column */}
        <aside className="space-y-6">
          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs">
            <h2 className="text-base font-semibold text-foreground">Rates</h2>
            <div className="mt-3 divide-y divide-border/60 text-sm">
              <div className="flex items-center justify-between py-2.5 first:pt-0">
                <span className="text-muted-foreground">Hourly rate</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {professional.hourlyRate === null
                    ? "Contact for pricing"
                    : `₹${professional.hourlyRate.toLocaleString("en-IN")}/hr`}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5 last:pb-0">
                <span className="text-muted-foreground">Fixed rate</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {professional.fixedRate === null
                    ? "Not set"
                    : `₹${professional.fixedRate.toLocaleString("en-IN")}`}
                </span>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs">
            <h2 className="text-base font-semibold text-foreground">Profile details</h2>
            <dl className="mt-3 divide-y divide-border/60 text-sm">
              <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0">
                <dt className="text-muted-foreground">Industry</dt>
                <dd className="text-right font-medium text-foreground">
                  {professional.industry ? capitalizeWords(professional.industry) : "Not specified"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">Work mode</dt>
                <dd className="text-right font-medium text-foreground">
                  {capitalizeWords(professional.workMode.replaceAll("_", " "))}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">Experience</dt>
                <dd className="text-right font-medium text-foreground tabular-nums">
                  {professional.experienceYears != null
                    ? `${professional.experienceYears} years`
                    : "Not specified"}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2.5 last:pb-0">
                <dt className="text-muted-foreground shrink-0">Service area</dt>
                <dd className="text-right font-medium text-foreground">
                  {professional.serviceArea
                    ? capitalizeWords(professional.serviceArea)
                    : "Not specified"}
                </dd>
              </div>
            </dl>
          </section>

          {/* Client Reviews Section */}
          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div>
                <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                  Client Reviews
                  <span className="text-sm font-medium text-muted-foreground tabular-nums">
                    ({reviewCount})
                  </span>
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Verified feedback from clients who hired this professional
                </p>
              </div>
              {reviewCount > 0 ? (
                <div className="flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-3 py-1.5 text-sm font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  <span>{professional.rating.toFixed(1)}</span>
                  <span className="text-xs font-normal text-muted-foreground">/ 5.0</span>
                </div>
              ) : (
                <span className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  No ratings yet
                </span>
              )}
            </div>

            {!professional.reviewsList || professional.reviewsList.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm text-muted-foreground">
                  No written reviews yet. Client ratings will appear here once projects are
                  completed.
                </p>
              </div>
            ) : (
              <>
                <div className="mt-5 space-y-3.5">
                  {paginatedReviews.map((review) => (
                    <div
                      key={review.id}
                      className="rounded-xl border border-border/80 bg-muted/20 p-4 transition-colors hover:border-border"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                            {review.reviewerName[0]?.toUpperCase() ?? "C"}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-foreground">
                              {capitalizeWords(review.reviewerName)}
                            </p>
                            {review.projectTitle && (
                              <p className="text-xs text-muted-foreground">
                                {capitalizeFirst(review.projectTitle)}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1 text-amber-500">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star
                                key={i}
                                className={`h-3.5 w-3.5 ${
                                  i < review.rating
                                    ? "fill-amber-400 text-amber-400"
                                    : "text-muted-foreground/30"
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {new Date(review.createdAt).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>
                        </div>
                      </div>

                      {review.comment ? (
                        <p className="mt-3 text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed">
                          &ldquo;{review.comment}&rdquo;
                        </p>
                      ) : (
                        <p className="mt-2 text-xs italic text-muted-foreground">
                          Rating only, no written comment.
                        </p>
                      )}

                      {review.professionalResponse && (
                        <div className="mt-3 rounded-lg border-l-2 border-primary bg-primary/5 p-3 text-xs">
                          <p className="font-semibold text-primary">Professional response:</p>
                          <p className="mt-1 text-muted-foreground">
                            {capitalizeFirst(review.professionalResponse)}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {professional.reviewsList.length > 0 && (
                  <PaginationControl
                    currentPage={reviewPage}
                    totalItems={professional.reviewsList.length}
                    pageSize={PAGE_SIZE}
                    onPageChange={setReviewPage}
                    className="mt-5 border-t border-border/60 pt-4"
                  />
                )}
              </>
            )}
          </section>
        </aside>
      </div>
      </div>
      <PageActionLoading
        active={requestStatus === "loading"}
        title="Sending hire request…"
        description="Delivering your job offer and terms to the professional."
      />
    </AppShell>
  );
}

export default function ProProfile() {
  return (
    <Suspense fallback={null}>
      <ProProfileContent />
    </Suspense>
  );
}
