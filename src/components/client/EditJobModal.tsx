"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  IndianRupee,
  Info,
  Loader2,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AddressMapPicker } from "@/components/AddressMapPicker";
import { CityAutocompleteInput } from "@/components/CityAutocompleteInput";
import { JobDocumentsUploader } from "@/components/client/JobDocumentsUploader";
import { ServiceTypeDropdown } from "@/components/ServiceTypeDropdown";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { MarketplaceCategory } from "@/lib/types/marketplace";
import { getAllStates, inferLocationFromAddress, matchIndiaLocation } from "@/lib/india-locations";
import { capitalizeFirst, capitalizeWords } from "@/lib/utils";
import {
  addJobMilestone,
  buildJobSavePayload,
  calculateDaysFromHours,
  computeDeadlineDate,
  computeHourlyProjectTotal,
  distributeMilestonePercentages,
  emptyJobForm,
  formatJobLocationSummary,
  formatJobMoney,
  getMaxPercentageForMilestone,
  mapApiJobToFormState,
  rebalanceMilestones,
  removeJobMilestone,
  segmentOptions,
  validateAllJobSections,
  type ApiJobRecord,
  type JobFormMilestone,
  type JobFormState,
  type PostingTiming,
  type SavedJobLocation,
} from "@/lib/client-job-form";

const SECTIONS = [
  { id: "edit-sec-details", label: "1. Details" },
  { id: "edit-sec-budget", label: "2. Budget & schedule" },
  { id: "edit-sec-milestones", label: "3. Milestones" },
  { id: "edit-sec-workmode", label: "4. Job type" },
  { id: "edit-sec-location", label: "5. Location" },
  { id: "edit-sec-review", label: "6. Review" },
];

export function EditJobModal({
  jobId,
  open,
  onOpenChange,
  onSaved,
}: {
  jobId: number | string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (job: unknown, mode: "draft" | "publish") => void;
}) {
  const [form, setForm] = useState<JobFormState>(emptyJobForm);
  const [jobStatus, setJobStatus] = useState<string>("OPEN");
  const [categories, setCategories] = useState<MarketplaceCategory[]>([]);
  const [savedLocations, setSavedLocations] = useState<SavedJobLocation[]>([]);
  const [primaryAddress, setPrimaryAddress] = useState("");
  const [selectedSavedLocationKey, setSelectedSavedLocationKey] = useState("");
  const [segment, setSegment] = useState("");
  const [postingTiming, setPostingTiming] = useState<PostingTiming>("TODAY");
  const [workPaceHours, setWorkPaceHours] = useState<number>(8);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingMode, setSavingMode] = useState<"draft" | "publish" | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [locationSearch, setLocationSearch] = useState("");
  const [savedSearchAddress, setSavedSearchAddress] = useState("");
  const [filesUploading, setFilesUploading] = useState(false);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const tomorrow = useMemo(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10), []);

  useEffect(() => {
    if (!open || !jobId) return;
    let cancelled = false;
    setLoading(true);
    setMessage("");
    setErrors({});
    setSelectedSavedLocationKey("");
    setLocationSearch("");
    setSavedSearchAddress("");

    Promise.all([
      fetch(`/api/v1/client/jobs/${encodeURIComponent(String(jobId))}`, { cache: "no-store" }).then(
        (r) => (r.ok ? r.json() : Promise.reject()),
      ),
      fetch("/api/v1/marketplace/categories").then((r) => (r.ok ? r.json() : [])),
      fetch("/api/v1/profile").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/v1/profile/locations").then((r) => (r.ok ? r.json() : { locations: [] })),
    ])
      .then(([jobRes, cats, profileRes, locRes]) => {
        if (cancelled) return;
        const job = jobRes?.job as ApiJobRecord | undefined;
        if (!job) {
          setMessage("Could not load job details.");
          return;
        }
        setCategories(Array.isArray(cats) ? cats : []);
        setJobStatus(job.status ?? "OPEN");

        const mapped = mapApiJobToFormState(job, today);
        setForm(mapped.form);
        setPostingTiming(mapped.postingTiming);
        setSegment(mapped.segment);

        const addr = (
          profileRes?.profile?.address ||
          profileRes?.account?.address ||
          ""
        ).trim();
        setPrimaryAddress(addr);

        const map = new Map<number, SavedJobLocation>();
        for (const loc of [
          ...(Array.isArray(profileRes?.profile?.savedLocations)
            ? profileRes.profile.savedLocations
            : []),
          ...(Array.isArray(locRes?.locations) ? locRes.locations : []),
        ]) {
          if (loc && loc.id) map.set(loc.id, loc);
        }
        setSavedLocations(Array.from(map.values()));
      })
      .catch(() => {
        if (!cancelled) setMessage("Failed to load job details for editing.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, jobId, today]);

  const update = <K extends keyof JobFormState>(key: K, value: JobFormState[K]) => {
    setForm((old) => ({ ...old, [key]: value }));
    setErrors((old) => {
      const next = { ...old };
      delete next[key];
      return next;
    });
  };

  const calculatedDays = useMemo(
    () => calculateDaysFromHours(Number(form.totalJobHours), workPaceHours),
    [form.totalJobHours, workPaceHours],
  );
  const hourlyProjectTotal = useMemo(
    () => computeHourlyProjectTotal(form.hourlyRate, form.totalJobHours),
    [form.hourlyRate, form.totalJobHours],
  );

  const segmentCategory = useMemo(
    () => categories.find((c) => c.parentId === null && c.segment === segment) ?? null,
    [categories, segment],
  );
  const topCategories = useMemo(
    () => (segmentCategory ? categories.filter((c) => c.parentId === segmentCategory.id) : []),
    [categories, segmentCategory],
  );
  const selectedCategory = useMemo(
    () => categories.find((c) => c.name === form.category) ?? null,
    [categories, form.category],
  );
  const activeTopCategory = useMemo(() => {
    if (!selectedCategory) return null;
    if (selectedCategory.parentId === segmentCategory?.id) return selectedCategory;
    return categories.find((c) => c.id === selectedCategory.parentId) ?? null;
  }, [categories, selectedCategory, segmentCategory]);
  const subCategories = useMemo(
    () => (activeTopCategory ? categories.filter((c) => c.parentId === activeTopCategory.id) : []),
    [categories, activeTopCategory],
  );

  useEffect(() => {
    if (!segment && activeTopCategory) setSegment(activeTopCategory.segment);
  }, [segment, activeTopCategory]);

  const locationOptions = useMemo(() => {
    const list: Array<{ key: string; label: string; address: string; isDefault: boolean }> = [];
    const seen = new Set<string>();
    for (const loc of savedLocations) {
      const trimmed = loc.address?.trim() ?? "";
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      list.push({
        key: `saved-${loc.id}`,
        label: loc.label?.trim() || (loc.isPrimary ? "Primary address" : "Saved address"),
        address: trimmed,
        isDefault: Boolean(loc.isPrimary),
      });
    }
    if (primaryAddress && !seen.has(primaryAddress.toLowerCase())) {
      list.unshift({
        key: "primary",
        label: "Primary profile address",
        address: primaryAddress,
        isDefault: list.every((item) => !item.isDefault),
      });
    }
    list.sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0));
    return list;
  }, [primaryAddress, savedLocations]);

  const activeSavedKey =
    selectedSavedLocationKey ||
    locationOptions.find(
      (opt) => opt.address.toLowerCase() === locationSearch.trim().toLowerCase(),
    )?.key ||
    "";

  const handleHoursChange = (rawHours: string, pace = workPaceHours) => {
    const hours = Number(rawHours);
    const activeStart =
      postingTiming === "SCHEDULED" ? form.jobDate || tomorrow : form.jobDate || today;
    if (Number.isFinite(hours) && hours > 0) {
      const autoDeadline = computeDeadlineDate(activeStart, hours, pace);
      setForm((old) => ({
        ...old,
        totalJobHours: rawHours,
        deadline: autoDeadline || old.deadline,
      }));
      setErrors((old) => {
        const next = { ...old };
        delete next.totalJobHours;
        delete next.deadline;
        return next;
      });
    } else {
      update("totalJobHours", rawHours);
    }
  };

  const handleStartDateChange = (newStartDate: string) => {
    setPostingTiming("SCHEDULED");
    const hours = Number(form.totalJobHours);
    if (form.timingType === "HOURLY" && Number.isFinite(hours) && hours > 0) {
      const autoDeadline = computeDeadlineDate(newStartDate, hours, workPaceHours);
      setForm((old) => ({
        ...old,
        jobDate: newStartDate,
        deadline: autoDeadline || old.deadline,
      }));
      setErrors((old) => {
        const next = { ...old };
        delete next.jobDate;
        delete next.deadline;
        return next;
      });
    } else {
      update("jobDate", newStartDate);
    }
  };

  const handleSelectPostToday = () => {
    setPostingTiming("TODAY");
    const hours = Number(form.totalJobHours);
    if (form.timingType === "HOURLY" && Number.isFinite(hours) && hours > 0) {
      const autoDeadline = computeDeadlineDate(today, hours, workPaceHours);
      setForm((old) => ({
        ...old,
        jobDate: today,
        deadline: autoDeadline || old.deadline,
      }));
      setErrors((old) => {
        const next = { ...old };
        delete next.jobDate;
        delete next.deadline;
        return next;
      });
    } else {
      update("jobDate", today);
    }
  };

  const handleSelectScheduleLater = () => {
    setPostingTiming("SCHEDULED");
    const nextDate = !form.jobDate || form.jobDate <= today ? tomorrow : form.jobDate;
    const hours = Number(form.totalJobHours);
    if (form.timingType === "HOURLY" && Number.isFinite(hours) && hours > 0) {
      const autoDeadline = computeDeadlineDate(nextDate, hours, workPaceHours);
      setForm((old) => ({
        ...old,
        jobDate: nextDate,
        deadline: autoDeadline || old.deadline,
      }));
      setErrors((old) => {
        const next = { ...old };
        delete next.jobDate;
        delete next.deadline;
        return next;
      });
    } else {
      update("jobDate", nextDate);
    }
  };

  const handleWorkPaceChange = (newPace: number) => {
    setWorkPaceHours(newPace);
    const hours = Number(form.totalJobHours);
    if (form.timingType === "HOURLY" && Number.isFinite(hours) && hours > 0) {
      const activeStart =
        postingTiming === "SCHEDULED" ? form.jobDate || tomorrow : form.jobDate || today;
      const autoDeadline = computeDeadlineDate(activeStart, hours, newPace);
      if (autoDeadline) {
        setForm((old) => ({ ...old, deadline: autoDeadline }));
        setErrors((old) => {
          const next = { ...old };
          delete next.deadline;
          return next;
        });
      }
    }
  };

  const handleSelectHourlyTiming = () => {
    update("timingType", "HOURLY");
    const hours = Number(form.totalJobHours);
    if (Number.isFinite(hours) && hours > 0) {
      const activeStart =
        postingTiming === "SCHEDULED" ? form.jobDate || tomorrow : form.jobDate || today;
      const autoDeadline = computeDeadlineDate(activeStart, hours, workPaceHours);
      if (autoDeadline) {
        setForm((old) => ({
          ...old,
          timingType: "HOURLY",
          deadline: autoDeadline,
        }));
      }
    }
  };

  const updateMilestone = (
    index: number,
    field: keyof JobFormMilestone,
    val: string | number | "",
  ) => {
    if (field === "percentage") {
      if (val === "" || val === null) {
        update(
          "milestones",
          form.milestones.map((m, i) => (i === index ? { ...m, percentage: "" } : m)),
        );
        return;
      }
      const numVal = typeof val === "number" ? val : parseInt(String(val), 10) || 0;
      if (form.milestones.length > 1) {
        update("milestones", distributeMilestonePercentages(form.milestones, index, numVal));
      } else if (form.milestones.length === 1) {
        const first = form.milestones[0];
        if (first) {
          update("milestones", [{ ...first, percentage: Math.min(100, Math.max(0, numVal)) }]);
        }
      }
      return;
    }
    update(
      "milestones",
      form.milestones.map((m, i) => (i === index ? { ...m, [field]: val } : m)),
    );
  };

  const totalMilestonePercentage = useMemo(
    () => form.milestones.reduce((acc, m) => acc + (Number(m.percentage) || 0), 0),
    [form.milestones],
  );
  const remainingMilestonePercentage = Math.max(0, 100 - totalMilestonePercentage);
  const isMilestoneExceeded = totalMilestonePercentage > 100;

  async function chooseLocation(key: string) {
    if (!key) {
      setSelectedSavedLocationKey("");
      return;
    }
    const option = locationOptions.find((item) => item.key === key);
    if (!option) return;
    setSelectedSavedLocationKey(key);
    setSavedSearchAddress(option.address);
    setLocationSearch(option.address);
    const inferred = inferLocationFromAddress(option.address);
    setForm((current) => ({
      ...current,
      locationLabel: option.label,
      ...(inferred.state ? { locationState: inferred.state } : {}),
      ...(inferred.district ? { locationDistrict: inferred.district } : {}),
    }));
    setErrors((old) => {
      const next = { ...old };
      delete next.locationMap;
      return next;
    });

    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(option.address)}`);
      const result = (await res.json()) as {
        results?: Array<{
          lat: number;
          lon: number;
          state?: string | null;
          district?: string | null;
          city?: string | null;
        }>;
      };
      const match = result.results?.[0];
      if (match && Number.isFinite(match.lat) && Number.isFinite(match.lon)) {
        const matched = matchIndiaLocation(match.state, match.district);
        setForm((current) => ({
          ...current,
          locationLat: match.lat,
          locationLng: match.lon,
          locationState: matched.state || current.locationState || (match.state ?? ""),
          locationDistrict:
            match.city || match.district || matched.district || current.locationDistrict,
        }));
      }
    } catch {
      // Allow manual pin placement
    }
  }

  function jumpToSection(sectionId: string) {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleSave(mode: "draft" | "publish") {
    if (!jobId) return;
    if (mode === "publish") {
      const validation = validateAllJobSections(form, postingTiming, today);
      if (Object.keys(validation.errors).length > 0) {
        setErrors(validation.errors);
        setMessage("Please review and complete the highlighted fields below.");
        if (validation.firstErrorSection) {
          jumpToSection(validation.firstErrorSection);
        }
        return;
      }
    }

    setSaving(true);
    setSavingMode(mode);
    setMessage("");
    try {
      const response = await fetch(`/api/v1/client/jobs/${encodeURIComponent(String(jobId))}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          buildJobSavePayload(
            form,
            hourlyProjectTotal,
            mode,
            jobStatus === "OPEN" ? "OPEN" : undefined,
          ),
        ),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setErrors(data?.fields ?? {});
        setMessage(data?.error ?? "Unable to update the job.");
        return;
      }
      toast.success(mode === "draft" ? "Job draft updated." : "Job updated successfully.");
      onOpenChange(false);
      onSaved?.(data?.job, mode);
    } catch {
      setMessage("A network error occurred. Your changes are still preserved here.");
    } finally {
      setSaving(false);
      setSavingMode(null);
    }
  }

  const isDraft = jobStatus === "DRAFT";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[90dvh] flex flex-col gap-0 p-0 overflow-hidden">
        <DialogHeader className="border-b border-border px-6 py-4 pr-12 shrink-0 bg-card">
          <DialogTitle className="text-xl font-bold tracking-tight">
            {isDraft ? "Edit & Publish Job Draft" : "Edit Job Details"}
          </DialogTitle>
          <DialogDescription>
            Review or update any section of your job post — all entered details are loaded below.
          </DialogDescription>
          {!loading && (
            <nav
              aria-label="Edit job sections"
              className="mt-3 flex flex-wrap gap-1.5 pt-1"
            >
              {SECTIONS.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => jumpToSection(sec.id)}
                  className="rounded-lg border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                >
                  {sec.label}
                </button>
              ))}
            </nav>
          )}
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
              <p className="text-sm font-medium">Loading job details…</p>
            </div>
          ) : (
            <>
              {message && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{message}</span>
                </div>
              )}

              {/* 1. DETAILS SECTION */}
              <section
                id="edit-sec-details"
                className="scroll-mt-4 rounded-2xl border border-border bg-card p-5 space-y-4"
              >
                <div className="flex items-center gap-2 border-b border-border/70 pb-3">
                  <FileText className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-base text-foreground">
                    1. Job Details
                  </h3>
                </div>

                <ModalField label="Job title" error={errors.title}>
                  <Input
                    value={form.title}
                    onChange={(e) => update("title", e.target.value)}
                    maxLength={160}
                    placeholder="What do you need done?"
                  />
                </ModalField>

                <ModalField label="Service Type" error={!segment && errors.category ? "Choose a service type." : undefined}>
                  <ServiceTypeDropdown
                    value={segment}
                    onChange={(newSegment) => {
                      setSegment(newSegment);
                      update("category", "");
                    }}
                    categories={categories}
                    error={!segment && errors.category ? "Choose a service type." : undefined}
                  />
                </ModalField>

                <div className="grid gap-4 sm:grid-cols-2">
                  {segment && (
                    <ModalField label="Category" error={errors.category}>
                      <div className="relative">
                        <select
                          value={activeTopCategory?.id ?? ""}
                          onChange={(e) => {
                            const top = topCategories.find((c) => c.id === Number(e.target.value));
                            update("category", top?.name ?? "");
                          }}
                          className={`h-10 w-full appearance-none rounded-xl border bg-background px-3.5 pr-10 text-sm font-medium capitalize ${errors.category ? "border-destructive" : "border-input"}`}
                        >
                          <option value="">Select Category</option>
                          {topCategories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {capitalizeWords(c.name)}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      </div>
                    </ModalField>
                  )}

                  {subCategories.length > 0 && (
                    <ModalField label="Sub-category">
                      <div className="relative">
                        <select
                          value={selectedCategory?.parentId != null ? selectedCategory.name : ""}
                          onChange={(e) =>
                            update("category", e.target.value || (activeTopCategory?.name ?? ""))
                          }
                          className="h-10 w-full appearance-none rounded-xl border border-input bg-background px-3.5 pr-10 text-sm font-medium capitalize"
                        >
                          <option value="">
                            General{" "}
                            {activeTopCategory?.name ? capitalizeWords(activeTopCategory.name) : "Category"}
                          </option>
                          {subCategories.map((c) => (
                            <option key={c.id} value={c.name}>
                              {capitalizeWords(c.name)}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      </div>
                    </ModalField>
                  )}
                </div>

                <ModalField label="Description" error={errors.description}>
                  <textarea
                    value={form.description}
                    onChange={(e) => update("description", e.target.value)}
                    maxLength={5000}
                    className="min-h-28 w-full rounded-md border border-input bg-background p-3 text-sm"
                    placeholder="Tell professionals what needs to be done..."
                  />
                </ModalField>

                <JobDocumentsUploader
                  attachments={form.attachments}
                  onChange={(next) => update("attachments", next)}
                  onUploadingChange={setFilesUploading}
                />
              </section>

              {/* 2. BUDGET & SCHEDULE SECTION */}
              <section
                id="edit-sec-budget"
                className="scroll-mt-4 rounded-2xl border border-border bg-card p-5 space-y-5"
              >
                <div className="flex items-center gap-2 border-b border-border/70 pb-3">
                  <IndianRupee className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-base text-foreground">
                    2. Budget &amp; Schedule
                  </h3>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => update("timingType", "FIXED")}
                    className={`rounded-lg border px-4 py-2 text-sm font-medium ${
                      form.timingType === "FIXED"
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-input"
                    }`}
                  >
                    {form.timingType === "FIXED" ? "●" : "○"} Budget range
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectHourlyTiming}
                    className={`rounded-lg border px-4 py-2 text-sm font-medium ${
                      form.timingType === "HOURLY"
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-input"
                    }`}
                  >
                    {form.timingType === "HOURLY" ? "●" : "○"} Hourly rate
                  </button>
                </div>

                {form.timingType === "FIXED" ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <ModalField label="Minimum budget (INR)" error={errors.budgetMin}>
                      <Input
                        type="number"
                        min="0"
                        value={form.budgetMin}
                        onChange={(e) => update("budgetMin", e.target.value)}
                        placeholder="₹ 0"
                      />
                    </ModalField>
                    <ModalField label="Maximum budget (INR)" error={errors.budgetMax}>
                      <Input
                        type="number"
                        min="0"
                        value={form.budgetMax}
                        onChange={(e) => update("budgetMax", e.target.value)}
                        placeholder="₹ 0"
                      />
                    </ModalField>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <ModalField label="Hourly rate (INR)" error={errors.hourlyRate}>
                        <Input
                          type="number"
                          min="1"
                          value={form.hourlyRate}
                          onChange={(e) => update("hourlyRate", e.target.value)}
                          placeholder="₹ 0 / hour"
                        />
                      </ModalField>
                      <ModalField label="Total job hours" error={errors.totalJobHours}>
                        <Input
                          type="number"
                          min="1"
                          max="10000"
                          step="1"
                          value={form.totalJobHours}
                          onChange={(e) => handleHoursChange(e.target.value)}
                          placeholder="e.g. 100"
                        />
                        {Number(form.totalJobHours) > 0 && (
                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1 font-medium text-primary">
                              <Clock className="h-3.5 w-3.5" />
                              {Number(form.totalJobHours).toLocaleString("en-IN")} hours ={" "}
                              <strong className="text-foreground">
                                {calculatedDays} {calculatedDays === 1 ? "day" : "days"}
                              </strong>{" "}
                              ({workPaceHours}h/day)
                            </span>
                            <select
                              value={workPaceHours}
                              onChange={(e) => handleWorkPaceChange(Number(e.target.value))}
                              className="h-6 rounded border border-border bg-background px-1.5 text-[11px] text-foreground"
                            >
                              <option value={12}>12 hrs/day</option>
                              <option value={10}>10 hrs/day</option>
                              <option value={8}>8 hrs/day</option>
                              <option value={6}>6 hrs/day</option>
                              <option value={4}>4 hrs/day</option>
                            </select>
                          </div>
                        )}
                      </ModalField>
                    </div>
                    <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
                      <span className="text-muted-foreground">Project total amount: </span>
                      <strong className="text-foreground">
                        {hourlyProjectTotal === null
                          ? "Enter hourly rate and total hours"
                          : `${formatJobMoney(hourlyProjectTotal)} (${formatJobMoney(Number(form.hourlyRate))} × ${Number(form.totalJobHours).toLocaleString("en-IN")} hrs)`}
                      </strong>
                    </div>
                  </div>
                )}

                <ModalField label="How urgent is this job?">
                  <select
                    value={form.urgency}
                    onChange={(e) => update("urgency", e.target.value as JobFormState["urgency"])}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="HIGH">Urgent — as soon as possible</option>
                    <option value="MEDIUM">Soon — within a few days</option>
                    <option value="LOW">Flexible — timing is flexible</option>
                  </select>
                </ModalField>

                <ModalField label="Payment method">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <OptionCard
                      checked={form.paymentMethod === "WALLET"}
                      onClick={() => update("paymentMethod", "WALLET")}
                      title="Wallet payment"
                      text="Pay milestone amounts through the platform wallet."
                    />
                    <OptionCard
                      checked={form.paymentMethod === "OFFLINE"}
                      onClick={() => update("paymentMethod", "OFFLINE")}
                      title="Offline payment"
                      text="Pay the professional directly outside the platform."
                    />
                  </div>
                </ModalField>

                <ModalField label="When should this job be posted?">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <OptionCard
                      checked={postingTiming === "TODAY"}
                      onClick={handleSelectPostToday}
                      title="Post today"
                      text="Show this job to professionals today."
                    />
                    <OptionCard
                      checked={postingTiming === "SCHEDULED"}
                      onClick={handleSelectScheduleLater}
                      title="Schedule for later"
                      text="Choose when professionals can see it."
                    />
                  </div>
                </ModalField>

                <div className="grid gap-4 sm:grid-cols-2">
                  <ModalField label="Project start date" error={errors.jobDate}>
                    <Input
                      type="date"
                      min={postingTiming === "SCHEDULED" ? tomorrow : today}
                      value={form.jobDate}
                      disabled={postingTiming === "TODAY"}
                      onChange={(e) => handleStartDateChange(e.target.value)}
                    />
                  </ModalField>
                  <ModalField label="Project end date" error={errors.deadline}>
                    <Input
                      type="date"
                      min={form.jobDate || today}
                      value={form.deadline}
                      onChange={(e) => update("deadline", e.target.value)}
                    />
                  </ModalField>
                </div>
              </section>

              {/* 3. MILESTONES SECTION */}
              <section
                id="edit-sec-milestones"
                className="scroll-mt-4 rounded-2xl border border-border bg-card p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    <h3 className="font-semibold text-base text-foreground">
                      3. Project Milestones
                    </h3>
                  </div>
                  {form.milestones.length > 0 && (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        isMilestoneExceeded
                          ? "border-destructive/30 bg-destructive/10 text-destructive"
                          : totalMilestonePercentage === 100
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700"
                            : "border-primary/30 bg-primary/10 text-primary"
                      }`}
                    >
                      {isMilestoneExceeded
                        ? `Total: ${totalMilestonePercentage}% (Exceeds 100%)`
                        : totalMilestonePercentage === 100
                          ? "100% Allocated"
                          : `${totalMilestonePercentage}% Allocated (${remainingMilestonePercentage}% left)`}
                    </span>
                  )}
                </div>

                {errors.milestones && (
                  <p className="text-xs text-destructive flex items-center gap-1">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {errors.milestones}
                  </p>
                )}

                {form.milestones.length === 0 ? (
                  <div className="rounded-xl border-2 border-dashed border-muted-foreground/25 bg-muted/20 p-5 text-center">
                    <p className="text-sm font-semibold">Default 100% Milestone on Completion</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      A single 100% milestone is created upon completion, or add custom split milestones below.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3 gap-1.5"
                      onClick={() =>
                        update("milestones", [
                          {
                            title: "Milestone 1: Project Kickoff & Initial Deliverable",
                            percentage: 50,
                            description: "",
                            validityDays: 0,
                          },
                          {
                            title: "Milestone 2: Final Delivery & Handover",
                            percentage: 50,
                            description: "",
                            validityDays: 0,
                          },
                        ])
                      }
                    >
                      <Plus className="h-4 w-4" /> Add Custom Milestones
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-blue-500/20 bg-blue-50/50 dark:bg-blue-950/20 p-3 text-xs text-muted-foreground flex items-start gap-2">
                      <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                      <span>
                        Each milestone must be at least 1%. Editing one percentage automatically rebalances the remaining milestones cleanly to 100%.
                      </span>
                    </div>
                    {form.milestones.map((milestone, index) => {
                      const projectTotal =
                        form.timingType === "HOURLY"
                          ? hourlyProjectTotal
                          : Number(form.budgetMax || form.budgetMin) || null;
                      const estAmount = projectTotal
                        ? Math.round((projectTotal * (Number(milestone.percentage) || 0)) / 100)
                        : null;
                      return (
                        <div
                          key={index}
                          className="rounded-xl border border-border bg-background/70 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
                            <div className="flex items-center gap-2">
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                                {index + 1}
                              </span>
                              <span className="text-sm font-semibold">Milestone {index + 1}</span>
                              {estAmount !== null && (
                                <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                                  ≈ ₹{estAmount.toLocaleString("en-IN")}
                                </span>
                              )}
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => update("milestones", removeJobMilestone(form.milestones, index))}
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                              title="Remove milestone"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="sm:col-span-2">
                              <ModalField
                                label="Milestone Title"
                                error={errors[`milestone_${index}_title`]}
                              >
                                <Input
                                  value={milestone.title}
                                  onChange={(e) => updateMilestone(index, "title", e.target.value)}
                                  maxLength={160}
                                />
                              </ModalField>
                            </div>
                            <ModalField
                              label="Percentage (%)"
                              error={errors[`milestone_${index}_percentage`]}
                            >
                              <div className="relative">
                                <Input
                                  type="number"
                                  min="1"
                                  max={getMaxPercentageForMilestone(form.milestones, index)}
                                  value={milestone.percentage ?? ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateMilestone(
                                      index,
                                      "percentage",
                                      val === "" ? "" : Number(val),
                                    );
                                  }}
                                  onBlur={() => {
                                    if (!milestone.percentage || Number(milestone.percentage) < 1) {
                                      updateMilestone(index, "percentage", 1);
                                    }
                                  }}
                                  className="pr-8"
                                />
                                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                                  %
                                </span>
                              </div>
                            </ModalField>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="sm:col-span-2">
                              <ModalField label="Deliverables / Description (Optional)">
                                <Input
                                  value={milestone.description || ""}
                                  onChange={(e) => updateMilestone(index, "description", e.target.value)}
                                  placeholder="Brief summary of deliverables"
                                  maxLength={500}
                                />
                              </ModalField>
                            </div>
                            <ModalField label="Validity">
                              <select
                                value={milestone.validityDays ?? 0}
                                onChange={(e) =>
                                  updateMilestone(index, "validityDays", Number(e.target.value))
                                }
                                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                              >
                                <option value={0}>None (Instant)</option>
                                <option value={3}>3 Days</option>
                                <option value={5}>5 Days</option>
                                <option value={7}>7 Days</option>
                              </select>
                            </ModalField>
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => update("milestones", addJobMilestone(form.milestones))}
                          className="gap-1.5 text-primary border-primary/30"
                        >
                          <Plus className="h-4 w-4" /> Add Milestone
                        </Button>
                        {form.milestones.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              update("milestones", rebalanceMilestones(form.milestones))
                            }
                            className="text-xs"
                          >
                            Split evenly
                          </Button>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => update("milestones", [])}
                        className="text-xs text-muted-foreground hover:text-destructive"
                      >
                        Reset to 100% default
                      </Button>
                    </div>
                  </div>
                )}
              </section>

              {/* 4. JOB TYPE SECTION */}
              <section
                id="edit-sec-workmode"
                className="scroll-mt-4 rounded-2xl border border-border bg-card p-5 space-y-4"
              >
                <div className="flex items-center gap-2 border-b border-border/70 pb-3">
                  <Briefcase className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-base text-foreground">
                    4. Job Type (Work Mode)
                  </h3>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <OptionCard
                    checked={form.workMode === "ON_SITE"}
                    onClick={() => update("workMode", "ON_SITE")}
                    title="On-site"
                    text="A professional comes to the job location."
                  />
                  <OptionCard
                    checked={form.workMode === "REMOTE"}
                    onClick={() => update("workMode", "REMOTE")}
                    title="Remote"
                    text="The work can be completed remotely."
                  />
                  <OptionCard
                    checked={form.workMode === "BOTH"}
                    onClick={() => update("workMode", "BOTH")}
                    title="Hybrid"
                    text="A mix of remote and on-site work."
                  />
                </div>
              </section>

              {/* 5. LOCATION SECTION */}
              <section
                id="edit-sec-location"
                className="scroll-mt-4 rounded-2xl border border-border bg-card p-5 space-y-4"
              >
                <div className="flex items-center gap-2 border-b border-border/70 pb-3">
                  <MapPin className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-base text-foreground">5. Job Location</h3>
                </div>

                {form.workMode === "REMOTE" ? (
                  <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">
                    This job is remote and does not require a physical location.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {locationOptions.length > 0 && (
                      <div className="space-y-2">
                        <label htmlFor="edit-saved-location" className="text-sm font-medium block">
                          Saved locations from your profile
                        </label>
                        <select
                          id="edit-saved-location"
                          value={activeSavedKey}
                          onChange={(e) => void chooseLocation(e.target.value)}
                          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-medium"
                        >
                          <option value="">Select a saved address</option>
                          {locationOptions.map((option) => (
                            <option key={option.key} value={option.key}>
                              {option.label}
                              {option.isDefault ? " (Default)" : ""} — {option.address}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className={errors.locationMap ? "rounded-lg border border-destructive p-2" : ""}>
                      <AddressMapPicker
                        id="edit-job-location"
                        value={locationSearch}
                        suppressSearchValue={savedSearchAddress}
                        coordinates={
                          form.locationLat !== null && form.locationLng !== null
                            ? [form.locationLat, form.locationLng]
                            : null
                        }
                        onChange={(value) => {
                          setSavedSearchAddress("");
                          setSelectedSavedLocationKey("");
                          setLocationSearch(value);
                        }}
                        onCoordinatesChange={(lat, lng) => {
                          setSelectedSavedLocationKey("");
                          update("locationLat", lat);
                          update("locationLng", lng);
                          setErrors((old) => {
                            if (!old.locationMap) return old;
                            const next = { ...old };
                            delete next.locationMap;
                            return next;
                          });
                        }}
                        onLocationChange={(state, city) => {
                          update("locationState", state);
                          update("locationDistrict", city);
                        }}
                      />
                      {errors.locationMap && (
                        <p className="mt-2 text-sm text-destructive">{errors.locationMap}</p>
                      )}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <ModalField label="State">
                        <select
                          value={form.locationState}
                          onChange={(event) => {
                            update("locationState", event.target.value);
                            update("locationDistrict", "");
                          }}
                          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        >
                          <option value="">Select state</option>
                          {getAllStates().map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </ModalField>
                      <ModalField label="City">
                        <CityAutocompleteInput
                          value={form.locationDistrict}
                          stateFilter={form.locationState}
                          onStateDetect={(detected) => update("locationState", detected)}
                          onChange={(city) => update("locationDistrict", city)}
                          placeholder="City"
                          className="h-10 rounded-md text-sm"
                        />
                      </ModalField>
                    </div>

                    <ModalField label="Full address" error={errors.locationAddress}>
                      <Input
                        value={form.locationAddress}
                        onChange={(e) => {
                          update("locationAddress", e.target.value);
                        }}
                        placeholder="Enter complete address"
                      />
                    </ModalField>
                  </div>
                )}
              </section>

              {/* 6. REVIEW SUMMARY SECTION */}
              <section
                id="edit-sec-review"
                className="scroll-mt-4 rounded-2xl border border-border bg-card p-5 space-y-3"
              >
                <div className="flex items-center gap-2 border-b border-border/70 pb-3">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-base text-foreground">
                    6. Review Summary
                  </h3>
                </div>
                <dl className="grid gap-3 sm:grid-cols-2 text-sm">
                  <ReviewRow label="Title" value={capitalizeWords(form.title) || "Not set"} />
                  <ReviewRow
                    label="Service Type / Category"
                    value={`${segment ? (segmentOptions.find((s) => s[0] === segment)?.[1] || capitalizeWords(segment)) : "—"} · ${form.category ? capitalizeWords(form.category) : "Not set"}`}
                  />
                  <ReviewRow
                    label="Budget"
                    value={
                      form.timingType === "HOURLY"
                        ? `${formatJobMoney(form.hourlyRate === "" ? null : Number(form.hourlyRate))}/hr × ${form.totalJobHours || "0"} hrs = ${formatJobMoney(hourlyProjectTotal)}`
                        : `${formatJobMoney(form.budgetMin === "" ? null : Number(form.budgetMin))} – ${formatJobMoney(form.budgetMax === "" ? null : Number(form.budgetMax))}`
                    }
                  />
                  <ReviewRow
                    label="Payment & Urgency"
                    value={`${form.paymentMethod === "OFFLINE" ? "Offline" : "Wallet"} · ${{ HIGH: "Urgent", MEDIUM: "Soon", LOW: "Flexible" }[form.urgency]}`}
                  />
                  <ReviewRow
                    label="Schedule"
                    value={`Start: ${postingTiming === "TODAY" ? `Today (${form.jobDate || today})` : form.jobDate || "Not set"} · End: ${form.deadline || "Not set"}`}
                  />
                  <ReviewRow
                    label="Job Type & Location"
                    value={`${{ ON_SITE: "On-site", REMOTE: "Remote", BOTH: "Hybrid" }[form.workMode]}${form.workMode !== "REMOTE" ? ` · ${formatJobLocationSummary(form, "No address")}` : ""}`}
                  />
                  <div className="sm:col-span-2">
                    <ReviewRow
                      label="Description"
                      value={capitalizeFirst(form.description) || "Not set"}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <ReviewRow
                      label="Documents & Media"
                      value={
                        form.attachments.length > 0
                          ? form.attachments.map((att) => att.fileName).join(", ")
                          : "None attached"
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <ReviewRow
                      label="Milestones"
                      value={
                        form.milestones.length > 0
                          ? form.milestones
                              .map((m, idx) => {
                                const pct = Number(m.percentage) || 0;
                                const validityLabel = m.validityDays
                                  ? ` · ${m.validityDays}d validity`
                                  : " · Instant";
                                return `${idx + 1}. ${capitalizeWords(m.title)} (${pct}%${validityLabel})`;
                              })
                              .join(" | ")
                          : "Default: 100% on Project Completion"
                      }
                    />
                  </div>
                </dl>
              </section>
            </>
          )}
        </div>

        <DialogFooter className="border-t border-border bg-card px-6 py-4 shrink-0 gap-2 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {isDraft && (
              <Button
                type="button"
                variant="outline"
                disabled={loading || saving || filesUploading}
                onClick={() => void handleSave("draft")}
              >
                {savingMode === "draft" ? "Saving draft…" : "Save draft"}
              </Button>
            )}
            <Button
              type="button"
              disabled={loading || saving || filesUploading}
              onClick={() => void handleSave("publish")}
              className="gap-1.5"
            >
              {savingMode === "publish" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isDraft ? "Publishing…" : "Saving changes…"}
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  {isDraft ? "Publish Job" : "Save Changes"}
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ModalField({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <div
        className={`mt-1.5 ${
          error
            ? "[&_input]:border-destructive [&_textarea]:border-destructive [&_select]:border-destructive"
            : ""
        }`}
      >
        {children}
      </div>
      {error && <span className="mt-1 block text-xs font-medium text-destructive">{error}</span>}
    </label>
  );
}

function OptionCard({
  checked,
  onClick,
  title,
  text,
}: {
  checked: boolean;
  onClick: () => void;
  title: string;
  text: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border p-3.5 text-left transition-colors ${
        checked
          ? "border-primary bg-primary/5 ring-1 ring-primary"
          : "border-input hover:border-primary/50"
      }`}
    >
      <span className="block text-sm font-semibold">
        {checked ? "●" : "○"} {title}
      </span>
      <span className="mt-1 block text-xs text-muted-foreground">{text}</span>
    </button>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 bg-background/60 p-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap font-medium text-foreground">{value}</dd>
    </div>
  );
}
