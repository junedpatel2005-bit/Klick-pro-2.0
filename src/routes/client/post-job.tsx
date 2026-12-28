"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  IndianRupee,
  FileText,
  Info,
  Lightbulb,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AddressMapPicker } from "@/components/AddressMapPicker";
import { JobDocumentsUploader } from "@/components/client/JobDocumentsUploader";
import { PageActionLoading } from "@/components/PageActionLoading";
import { ServiceTypeDropdown } from "@/components/ServiceTypeDropdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MarketplaceCategory } from "@/lib/types/marketplace";
import { inferLocationFromAddress, matchIndiaLocation } from "@/lib/india-locations";
import { capitalizeFirst, capitalizeWords } from "@/lib/utils";
import { trackJobPosted } from "@/lib/analytics";
import {
  HOURS_PER_WORK_DAY,
  addJobMilestone,
  asJobDate,
  buildJobSavePayload,
  calculateDaysFromHours,
  computeDeadlineDate,
  computeHourlyProjectTotal,
  distributeMilestonePercentages,
  emptyJobForm,
  formatJobLocationSummary,
  formatJobMoney,
  getMaxPercentageForMilestone,
  rebalanceMilestones,
  removeJobMilestone,
  segmentOptions,
  validateJobStep,
  type JobFormMilestone,
  type JobFormState,
  type PostingTiming,
  type SavedJobLocation,
} from "@/lib/client-job-form";

export { HOURS_PER_WORK_DAY, calculateDaysFromHours, computeDeadlineDate };
export type { JobFormMilestone };

type Form = JobFormState;
type SavedLocation = SavedJobLocation;
const empty: Form = emptyJobForm;
const asDate = asJobDate;
const money = formatJobMoney;
const steps = ["Details", "Budget & schedule", "Milestones", "Job type", "Location", "Review"];
const postingInstructions = [
  {
    stepIndex: 0,
    title: "Clear Title & Scope",
    subtitle: "Job Details",
    icon: FileText,
    summary: "Write a specific job title and detailed project description.",
    detail:
      "Clearly describe the exact task, required deliverables, skill level, and any materials or tools needed. Clear posts receive higher quality proposals.",
  },
  {
    stepIndex: 1,
    title: "Fair Budget & Schedule",
    subtitle: "Budget & Timing",
    icon: IndianRupee,
    summary: "Set competitive rates and realistic timelines.",
    detail:
      "Define an appropriate fixed budget range or hourly rate aligned with Indian market rates. Include a realistic start date and completion deadline.",
  },
  {
    stepIndex: 2,
    title: "Milestone Payments",
    subtitle: "Escrow Milestones",
    icon: ShieldCheck,
    summary: "Break projects into safe, verifiable checkpoints.",
    detail:
      "Divide your work into clear phases. Your funds stay protected in platform escrow and are only released after you inspect and approve each milestone.",
  },
  {
    stepIndex: 3,
    title: "Work Mode & Type",
    subtitle: "Work Environment",
    icon: Briefcase,
    summary: "Specify on-site, remote, or hybrid work expectations.",
    detail:
      "Let professionals know whether in-person presence is mandatory and specify any site access conditions, tools, or safety equipment required.",
  },
  {
    stepIndex: 4,
    title: "Precise Location",
    subtitle: "Job Address",
    icon: MapPin,
    summary: "Pinpoint your exact address on the interactive map.",
    detail:
      "Set your complete address and landmark accurately so nearby verified professionals can calculate travel distance and respond swiftly.",
  },
];
const postJobDraftKey = "klick-pro:post-job-draft";

export default function PostJob() {
  const router = useRouter();
  const editJobId =
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("edit");
  const [step, setStep] = useState(0),
    [maxStep, setMaxStep] = useState(0),
    [form, setForm] = useState<Form>(empty),
    [id, setId] = useState<number | null>(null),
    [categories, setCategories] = useState<MarketplaceCategory[]>([]),
    [primary, setPrimary] = useState<string>(""),
    [savedLocations, setSavedLocations] = useState<SavedLocation[]>([]),
    [selectedSavedLocationKey, setSelectedSavedLocationKey] = useState<string>(""),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [message, setMessage] = useState(""),
    [saving, setSaving] = useState(false),
    [savingMode, setSavingMode] = useState<"draft" | "publish" | null>(null),
    [segment, setSegment] = useState(""),
    [hydrated, setHydrated] = useState(false),
    [postingTiming, setPostingTiming] = useState<PostingTiming>("TODAY"),
    [locationSearch, setLocationSearch] = useState(""),
    [savedSearchAddress, setSavedSearchAddress] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const update = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((old) => ({ ...old, [key]: value }));
    setErrors((old) => {
      const next = { ...old };
      delete next[key];
      return next;
    });
  };
  const selectPaymentMethod = (paymentMethod: Form["paymentMethod"]) => {
    setForm((old) => ({
      ...old,
      paymentMethod,
    }));
    setErrors((old) => {
      const next = { ...old };
      delete next.paymentMethod;
      delete next.workMode;
      return next;
    });
  };
  const [workPaceHours, setWorkPaceHours] = useState<number>(8);
  const [filesUploading, setFilesUploading] = useState(false);
  const calculatedDays = useMemo(
    () => calculateDaysFromHours(Number(form.totalJobHours), workPaceHours),
    [form.totalJobHours, workPaceHours],
  );

  const handleHoursChange = (rawHours: string, pace = workPaceHours) => {
    const hours = Number(rawHours);
    const activeStartDate =
      postingTiming === "SCHEDULED" ? form.jobDate || tomorrow : form.jobDate || today;

    if (Number.isFinite(hours) && hours > 0) {
      const autoDeadline = computeDeadlineDate(activeStartDate, hours, pace);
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
      const activeStartDate =
        postingTiming === "SCHEDULED" ? form.jobDate || tomorrow : form.jobDate || today;
      const autoDeadline = computeDeadlineDate(activeStartDate, hours, newPace);
      if (autoDeadline) {
        setForm((old) => ({
          ...old,
          deadline: autoDeadline,
        }));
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
      const activeStartDate =
        postingTiming === "SCHEDULED" ? form.jobDate || tomorrow : form.jobDate || today;
      const autoDeadline = computeDeadlineDate(activeStartDate, hours, workPaceHours);
      if (autoDeadline) {
        setForm((old) => ({
          ...old,
          timingType: "HOURLY",
          deadline: autoDeadline,
        }));
        setErrors((old) => {
          const next = { ...old };
          delete next.deadline;
          return next;
        });
      }
    }
  };
  useEffect(() => {
    void fetch("/api/v1/marketplace/categories")
      .then((r) => (r.ok ? r.json() : []))
      .then(setCategories)
      .catch(() => setMessage("Categories could not be loaded."));
    void fetch("/api/v1/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            account?: {
              address?: string | null;
            } | null;
            profile?: {
              address?: string | null;
              savedLocations?: SavedLocation[];
            } | null;
          } | null,
        ) => {
          if (!data) return;
          const address = (data.profile?.address || data.account?.address || "").trim();
          if (address) {
            setPrimary(address);
          }
          if (Array.isArray(data.profile?.savedLocations) && data.profile.savedLocations.length > 0) {
            setSavedLocations((prev) => {
              const map = new Map<number, SavedLocation>();
              for (const loc of [...prev, ...(data.profile?.savedLocations ?? [])]) {
                if (loc && loc.id) map.set(loc.id, loc);
              }
              return Array.from(map.values());
            });
          }
        },
      )
      .catch(() => {});
    void fetch("/api/v1/profile/locations")
      .then((r) => (r.ok ? r.json() : { locations: [] }))
      .then((data: { locations?: SavedLocation[] }) => {
        if (Array.isArray(data.locations) && data.locations.length > 0) {
          setSavedLocations((prev) => {
            const map = new Map<number, SavedLocation>();
            for (const loc of [...prev, ...data.locations!]) {
              if (loc && loc.id) map.set(loc.id, loc);
            }
            return Array.from(map.values());
          });
        }
      })
      .catch(() => setSavedLocations([]));
    const edit = editJobId;
    if (!edit) {
      try {
        const draft = JSON.parse(localStorage.getItem(postJobDraftKey) ?? "null");
        if (draft?.form) {
          const draftForm = { ...empty, ...draft.form } as Form;
          setForm({
            ...draftForm,
            jobDate: draftForm.jobDate || today,
            attachments: Array.isArray(draftForm.attachments) ? draftForm.attachments : [],
            milestones: Array.isArray(draftForm.milestones) ? draftForm.milestones : [],
          });
          setPostingTiming(draftForm.jobDate && draftForm.jobDate > today ? "SCHEDULED" : "TODAY");
        } else {
          setForm((current) => ({ ...current, jobDate: today }));
        }
        const urlParams = new URLSearchParams(window.location.search);
        const paramSub = urlParams.get("sub")?.trim();
        const paramCat = urlParams.get("category")?.trim();
        const initialCat = paramSub || paramCat;
        if (initialCat) {
          setForm((current) => ({ ...current, category: initialCat }));
        }
        // Restore the last active section when returning to an in-progress draft
        const savedStep =
          typeof draft?.step === "number" && Number.isInteger(draft.step)
            ? Math.min(Math.max(draft.step, 0), steps.length - 1)
            : 0;
        const savedMaxStep =
          typeof draft?.maxStep === "number" && Number.isInteger(draft.maxStep)
            ? Math.min(Math.max(draft.maxStep, savedStep), steps.length - 1)
            : savedStep;
        setStep(savedStep);
        setMaxStep(savedMaxStep);
      } catch {
        // Ignore an invalid local draft and start with a blank form.
      }
    }
    setHydrated(true);
    if (edit && /^\d+$/.test(edit)) {
      void fetch(`/api/v1/client/jobs/${edit}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then(({ job }) => {
          setId(job.id);
          setMaxStep(5);
          try {
            const rawEditStep = localStorage.getItem(`klick-pro:post-job-edit-step:${edit}`);
            const parsedEditStep = rawEditStep !== null ? Number(rawEditStep) : NaN;
            if (Number.isInteger(parsedEditStep)) {
              setStep(Math.min(Math.max(parsedEditStep, 0), steps.length - 1));
            }
          } catch {
            // ignore storage read error
          }
          setForm({
            title: job.title ?? "",
            category: job.category ?? "",
            description: job.description ?? "",
            timingType: job.timingType === "HOURLY" ? "HOURLY" : "FIXED",
            paymentMethod: job.paymentMethod === "OFFLINE" ? "OFFLINE" : "WALLET",
            budgetMin: job.budgetMin?.toString() ?? "",
            budgetMax: job.budgetMax?.toString() ?? "",
            hourlyRate: job.hourlyRate?.toString() ?? "",
            totalJobHours: job.totalJobHours?.toString() ?? "",
            urgency: job.urgency,
            jobDate: asDate(job.jobDate) || today,
            deadline: asDate(job.deadline),
            workMode: job.workMode,
            locationLabel: job.locationLabel ?? "",
            locationAddress: job.locationAddress ?? "",
            locationState: job.locationState ?? "",
            locationDistrict: job.locationDistrict ?? "",
            locationLat: job.locationLat,
            locationLng: job.locationLng,
            attachments: Array.isArray(job.attachments)
              ? job.attachments
                  .filter(
                    (att: { storedFileId?: number | null; fileName?: string | null }) =>
                      Boolean(att.fileName) && typeof att.storedFileId === "number",
                  )
                  .map(
                    (att: {
                      id?: number;
                      storedFileId: number;
                      fileName: string;
                      fileType?: string | null;
                      fileSize?: number | null;
                      previewUrl?: string | null;
                    }) => ({
                      id: att.id,
                      storedFileId: att.storedFileId,
                      fileName: att.fileName,
                      fileType: att.fileType ?? null,
                      fileSize: att.fileSize ?? null,
                      previewUrl:
                        att.previewUrl ?? `/api/marketplace/job-files/${att.storedFileId}`,
                      isDraftUpload: false,
                    }),
                  )
              : [],
            milestones: Array.isArray(job.milestones)
              ? job.milestones.map(
                  (m: {
                    id?: number;
                    title?: string;
                    percentage?: number;
                    description?: string;
                  }) => ({
                    id: m.id,
                    title: m.title ?? "",
                    percentage: m.percentage ?? 100,
                    description: m.description ?? "",
                  }),
                )
              : [],
          });
          setPostingTiming(job.jobDate && asDate(job.jobDate) > today ? "SCHEDULED" : "TODAY");
        })
        .catch(() => setMessage("This draft could not be opened."));
    }
  }, [editJobId, today]);
  useEffect(() => {
    if (!hydrated || editJobId) return;
    localStorage.setItem(postJobDraftKey, JSON.stringify({ form, step, maxStep }));
  }, [editJobId, form, hydrated, maxStep, step]);

  useEffect(() => {
    if (!hydrated || !editJobId || !/^\d+$/.test(editJobId) || id === null) return;
    try {
      localStorage.setItem(`klick-pro:post-job-edit-step:${editJobId}`, String(step));
    } catch {
      // ignore storage write error
    }
  }, [editJobId, hydrated, id, step]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [step]);

  const handleClearDraft = () => {
    try {
      localStorage.removeItem(postJobDraftKey);
    } catch {
      // ignore
    }
    setLocationSearch("");
    setSavedSearchAddress("");
    setSelectedSavedLocationKey("");
    setForm({ ...empty, jobDate: today });
    setStep(0);
    setMaxStep(0);
    setMessage("");
  };

  const addMilestone = () => {
    update("milestones", addJobMilestone(form.milestones));
  };

  const removeMilestone = (index: number) => {
    update("milestones", removeJobMilestone(form.milestones, index));
  };

  const updateMilestone = (
    index: number,
    field: keyof JobFormMilestone,
    val: string | number | "",
  ) => {
    if (field === "percentage") {
      if (val === "" || val === null) {
        const next = form.milestones.map((m, i) => (i === index ? { ...m, percentage: "" } : m));
        update("milestones", next as JobFormMilestone[]);
        return;
      }
      const numVal = typeof val === "number" ? val : parseInt(String(val), 10) || 0;
      if (form.milestones.length > 1) {
        const next = distributeMilestonePercentages(form.milestones, index, numVal);
        update("milestones", next as JobFormMilestone[]);
        return;
      } else if (form.milestones.length === 1) {
        const first = form.milestones[0];
        if (first) {
          const clamped = Math.min(100, Math.max(0, numVal));
          const next = [{ ...first, percentage: clamped }];
          update("milestones", next as JobFormMilestone[]);
        }
        return;
      }
    }
    const next = form.milestones.map((m, i) =>
      i === index ? { ...m, [field]: val } : m,
    ) as JobFormMilestone[];
    update("milestones", next);
  };

  const autoFillRemaining = () => {
    const currentSum = form.milestones.reduce((acc, m) => acc + (Number(m.percentage) || 0), 0);
    const remaining = 100 - currentSum;
    if (remaining <= 0) return;
    if (form.milestones.length === 0) {
      update("milestones", [{ title: "Milestone 1", percentage: 100, description: "" }]);
    } else {
      const lastIndex = form.milestones.length - 1;
      const last = form.milestones[lastIndex];
      if (last) {
        updateMilestone(lastIndex, "percentage", (last.percentage || 0) + remaining);
      }
    }
  };

  const splitMilestonesEvenly = () => {
    update("milestones", rebalanceMilestones(form.milestones));
  };

  const totalMilestonePercentage = useMemo(
    () => form.milestones.reduce((acc, m) => acc + (Number(m.percentage) || 0), 0),
    [form.milestones],
  );
  const remainingMilestonePercentage = Math.max(0, 100 - totalMilestonePercentage);
  const isMilestoneExceeded = totalMilestonePercentage > 100;
  const hourlyProjectTotal = useMemo(
    () => computeHourlyProjectTotal(form.hourlyRate, form.totalJobHours),
    [form.hourlyRate, form.totalJobHours],
  );

  const payload = (mode: "draft" | "publish") =>
    buildJobSavePayload(form, hourlyProjectTotal, mode);
  const clientCheck = () => {
    const e = validateJobStep(step, form, postingTiming, today);
    setErrors(e);
    return !Object.keys(e).length;
  };
  async function save(mode: "draft" | "publish") {
    let keepLoadingUntilNavigation = false;
    setSaving(true);
    setSavingMode(mode);
    setMessage("");
    try {
      const url = id ? `/api/v1/client/jobs/${id}` : "/api/v1/client/jobs";
      const r = await fetch(url, {
        method: id ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload(mode)),
      });
      const data = await r.json().catch(() => null);
      if (!r.ok) {
        setErrors(data?.fields ?? {});
        let friendlyMsg = data?.error ?? "Could not save the job.";
        if (
          friendlyMsg.includes("PrismaClientValidationError") ||
          friendlyMsg.includes("Invalid `") ||
          friendlyMsg.includes("Unknown argument") ||
          friendlyMsg.includes("invocation in") ||
          r.status >= 500
        ) {
          friendlyMsg = "Unable to post job right now. Please verify all details and try again.";
        }
        setMessage(friendlyMsg);
        const focus = Object.keys(data?.fields ?? {})[0];
        const focusStep =
          focus && ["title", "category", "description"].includes(focus)
            ? 0
            : focus &&
                ["budgetMin", "budgetMax", "hourlyRate", "totalJobHours", "deadline"].includes(
                  focus,
                )
              ? 1
              : focus && ["milestones"].includes(focus)
                ? 2
                : focus === "workMode"
                  ? 3
                  : focus === "locationAddress" || focus === "locationMap"
                    ? 4
                    : null;
        if (focusStep !== null) {
          setStep(focusStep);
          setMaxStep((prev) => Math.max(prev, focusStep));
        }
        return;
      }
      if (data?.job) {
        setId(data.job.id);
      }
      if (mode === "publish") {
        localStorage.removeItem(postJobDraftKey);
        if (editJobId && /^\d+$/.test(editJobId)) {
          try {
            localStorage.removeItem(`klick-pro:post-job-edit-step:${editJobId}`);
          } catch {
            // ignore storage remove error
          }
        }
        try {
          sessionStorage.setItem("klickpro:job-posted", "1");
        } catch {
          /* ignore storage error */
        }
        keepLoadingUntilNavigation = true;
        trackJobPosted(form.category);
        router.push("/my-jobs?posted=1");
      } else setMessage("Draft saved.");
    } catch {
      setMessage("A network error occurred. Your form values are still here.");
    } finally {
      if (!keepLoadingUntilNavigation) {
        setSaving(false);
        setSavingMode(null);
      }
    }
  }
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
    const list: Array<{
      key: string;
      label: string;
      address: string;
      isDefault: boolean;
    }> = [];
    const seenAddresses = new Set<string>();

    for (const location of savedLocations) {
      const trimmedAddress = location.address?.trim() ?? "";
      if (!trimmedAddress) continue;
      const lower = trimmedAddress.toLowerCase();
      if (seenAddresses.has(lower)) continue;
      seenAddresses.add(lower);

      const label = location.label?.trim()
        ? location.label.trim()
        : location.isPrimary
          ? "Primary address"
          : "Saved address";

      list.push({
        key: `saved-${location.id}`,
        label,
        address: trimmedAddress,
        isDefault: Boolean(location.isPrimary),
      });
    }

    const trimmedPrimary = primary?.trim() ?? "";
    if (trimmedPrimary && !seenAddresses.has(trimmedPrimary.toLowerCase())) {
      list.unshift({
        key: "primary",
        label: "Primary profile address",
        address: trimmedPrimary,
        isDefault: list.every((item) => !item.isDefault),
      });
    }

    // Ensure the default location is placed first
    list.sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0));

    return list;
  }, [primary, savedLocations]);

  const activeSavedKey =
    selectedSavedLocationKey ||
    locationOptions.find(
      (option) => option.address.toLowerCase() === locationSearch.trim().toLowerCase(),
    )?.key ||
    "";

  async function chooseLocation(key: string, fallbackAddress?: string, fallbackLabel?: string) {
    if (!key) {
      setSelectedSavedLocationKey("");
      return;
    }
    const option = locationOptions.find((item) => item.key === key);
    const label = option?.label ?? fallbackLabel ?? "Saved address";
    const address = option?.address ?? fallbackAddress ?? "";
    if (!address) return;

    setSelectedSavedLocationKey(key);
    setSavedSearchAddress(address);
    setLocationSearch(address);
    const inferred = inferLocationFromAddress(address);

    setForm((current) => ({
      ...current,
      locationLabel: label,
      locationAddress: address,
      ...(inferred.state ? { locationState: inferred.state } : {}),
      ...(inferred.district ? { locationDistrict: inferred.district } : {}),
    }));
    setErrors((old) => {
      const next = { ...old };
      delete next.locationMap;
      delete next.locationAddress;
      delete next.locationState;
      delete next.locationDistrict;
      return next;
    });

    try {
      const response = await fetch(`/api/geocode?q=${encodeURIComponent(address)}`);
      const result = (await response.json()) as {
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
      // The client can still place the map pin manually if lookup fails.
    }
  }
  return (
    <div className="w-full">
      <PageActionLoading
        active={saving}
        title={savingMode === "publish" ? "Posting your job…" : "Saving your draft…"}
        description={
          savingMode === "publish"
            ? "We’re publishing your job and preparing it for qualified professionals."
            : "We’re safely saving your progress so you can continue later."
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Create a job</h1>
          <p className="mt-1 text-muted-foreground">Tell qualified professionals what you need.</p>
        </div>
        {hydrated && !editJobId && (form.title || form.description || form.category) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClearDraft}
            className="text-xs text-muted-foreground hover:text-destructive"
          >
            Start fresh
          </Button>
        )}
      </div>

      <div className="mt-7 grid grid-cols-1 items-start gap-6 md:grid-cols-12 lg:gap-8">
        <div className="min-w-0 md:col-span-7 lg:col-span-8">
          <ol className="grid grid-cols-6 gap-1" aria-label="Job posting steps">
        {steps.map((label, index) => {
          const reachable = index <= maxStep;
          const stepLabel = (
            <>
              {index + 1}. <span className="hidden sm:inline">{label}</span>
            </>
          );
          return (
            <li key={label} className="min-w-0">
              <div className={`h-1 rounded ${index <= step ? "bg-primary" : "bg-muted"}`} />
              {reachable ? (
                <button
                  type="button"
                  onClick={() => setStep(index)}
                  className={`mt-2 block w-full text-center text-xs sm:text-sm ${index === step ? "font-semibold text-primary" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {stepLabel}
                </button>
              ) : (
                <span className="mt-2 block text-center text-xs text-muted-foreground sm:text-sm">
                  {stepLabel}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <section className="mt-7 rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
        {step === 0 && (
          <div className="space-y-5">
            <h2 className="text-lg font-bold tracking-tight text-foreground">Tell us about the job</h2>
            <Field label="Job title" error={errors.title}>
              <Input
                value={form.title}
                onChange={(e) => update("title", e.target.value)}
                maxLength={160}
                placeholder="What do you need done?"
              />
            </Field>
            <Field label="Service Type" error={!segment && errors.category ? "Choose a service type." : undefined}>
              <ServiceTypeDropdown
                value={segment}
                onChange={(newSegment) => {
                  setSegment(newSegment);
                  update("category", "");
                }}
                categories={categories}
                error={!segment && errors.category ? "Choose a service type." : undefined}
              />
            </Field>
            {segment && (
              <Field label="Category" error={errors.category}>
                <div className="relative">
                  <select
                    value={activeTopCategory?.id ?? ""}
                    onChange={(e) => {
                      const top = topCategories.find((c) => c.id === Number(e.target.value));
                      update("category", top?.name ?? "");
                    }}
                    className={`h-11 w-full appearance-none rounded-xl border bg-background px-3.5 pr-10 text-sm font-medium transition-colors hover:border-foreground/30 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-xs capitalize ${errors.category ? "border-destructive" : "border-input"}`}
                  >
                    <option value="">Select Category</option>
                    {topCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {capitalizeWords(c.name)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                </div>
              </Field>
            )}
            {subCategories.length > 0 && (
              <Field label="Sub-category">
                <div className="relative">
                  <select
                    value={selectedCategory?.parentId != null ? selectedCategory.name : ""}
                    onChange={(e) =>
                      update("category", e.target.value || (activeTopCategory?.name ?? ""))
                    }
                    className="h-11 w-full appearance-none rounded-xl border border-input bg-background px-3.5 pr-10 text-sm font-medium transition-colors hover:border-foreground/30 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-xs capitalize"
                  >
                    <option value="">
                      General {activeTopCategory?.name ? capitalizeWords(activeTopCategory.name) : "Category"}
                    </option>
                    {subCategories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {capitalizeWords(c.name)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                </div>
              </Field>
            )}
            <Field label="Description" error={errors.description}>
              <textarea
                value={form.description}
                onChange={(e) => update("description", e.target.value)}
                maxLength={5000}
                className="min-h-36 w-full rounded-md border border-input bg-background p-3"
                placeholder="Tell professionals what needs to be done..."
              />
            </Field>
            <JobDocumentsUploader
              attachments={form.attachments}
              onChange={(next) => update("attachments", next)}
              onUploadingChange={setFilesUploading}
            />
          </div>
        )}
        {step === 1 && (
          <div className="space-y-5">
            <h2 className="text-lg font-bold tracking-tight text-foreground">Budget & schedule</h2>
            <div className="flex gap-4">
              <Choice
                checked={form.timingType === "FIXED"}
                onClick={() => update("timingType", "FIXED")}
                label="Budget range"
              />
              <Choice
                checked={form.timingType === "HOURLY"}
                onClick={handleSelectHourlyTiming}
                label="Hourly rate"
              />
            </div>
            {form.timingType === "FIXED" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Minimum budget (INR)" error={errors.budgetMin}>
                  <Input
                    type="number"
                    min="0"
                    value={form.budgetMin}
                    onChange={(e) => update("budgetMin", e.target.value)}
                    placeholder="₹ 0"
                  />
                </Field>
                <Field label="Maximum budget (INR)" error={errors.budgetMax}>
                  <Input
                    type="number"
                    min="0"
                    value={form.budgetMax}
                    onChange={(e) => update("budgetMax", e.target.value)}
                    placeholder="₹ 0"
                  />
                </Field>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Hourly rate (INR)" error={errors.hourlyRate}>
                    <Input
                      type="number"
                      min="1"
                      value={form.hourlyRate}
                      onChange={(e) => update("hourlyRate", e.target.value)}
                      placeholder="₹ 0 / hour"
                    />
                  </Field>
                  <Field label="Total job hours" error={errors.totalJobHours}>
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
                          (at {workPaceHours}h/day)
                        </span>
                        <div className="flex items-center gap-1">
                          <span className="text-[11px]">Pace:</span>
                          <select
                            value={workPaceHours}
                            onChange={(e) => handleWorkPaceChange(Number(e.target.value))}
                            className="h-6 rounded border border-border bg-background px-1.5 text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                          >
                            <option value={12}>12 hrs/day (Extended)</option>
                            <option value={10}>10 hrs/day (Intensive)</option>
                            <option value={8}>8 hrs/day (Full-time)</option>
                            <option value={6}>6 hrs/day (Standard)</option>
                            <option value={4}>4 hrs/day (Part-time)</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </Field>
                </div>
                <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <p className="text-sm text-muted-foreground">Project total amount</p>
                      <p className="mt-1 text-lg font-semibold text-foreground">
                        {hourlyProjectTotal === null
                          ? "Enter hourly rate and total hours"
                          : `${money(hourlyProjectTotal)} (${money(Number(form.hourlyRate))} × ${Number(form.totalJobHours).toLocaleString("en-IN")} hours)`}
                      </p>
                    </div>
                    {Number(form.totalJobHours) > 0 && calculatedDays > 0 && (
                      <div className="sm:text-right border-t sm:border-t-0 pt-2 sm:pt-0 border-primary/10">
                        <p className="text-xs text-muted-foreground">Estimated duration</p>
                        <p className="mt-0.5 text-sm font-semibold text-primary">
                          {calculatedDays} {calculatedDays === 1 ? "working day" : "working days"}{" "}
                          <span className="text-xs font-normal text-muted-foreground">
                            ({Number(form.totalJobHours)}h ÷ {workPaceHours}h/day)
                          </span>
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
            <Field label="How urgent is this job?">
              <select
                value={form.urgency}
                onChange={(e) => update("urgency", e.target.value as Form["urgency"])}
                className="h-10 w-full rounded-md border border-input bg-background px-3"
              >
                <option value="HIGH">Urgent — as soon as possible</option>
                <option value="MEDIUM">Soon — within a few days</option>
                <option value="LOW">Flexible — timing is flexible</option>
              </select>
            </Field>
            <Field label="Payment method">
              <div className="grid gap-3 sm:grid-cols-2">
                <Mode
                  checked={form.paymentMethod === "WALLET"}
                  onClick={() => selectPaymentMethod("WALLET")}
                  title="Wallet payment"
                  text="Pay milestone amounts through the platform wallet."
                />
                <Mode
                  checked={form.paymentMethod === "OFFLINE"}
                  onClick={() => selectPaymentMethod("OFFLINE")}
                  title="Offline payment"
                  text="Pay the professional directly outside the platform."
                />
              </div>
            </Field>
            <Field label="When should this job be posted?">
              <div className="grid gap-3 sm:grid-cols-2">
                <Mode
                  checked={postingTiming === "TODAY"}
                  onClick={handleSelectPostToday}
                  title="Post today"
                  text="Show this job to professionals today."
                />
                <Mode
                  checked={postingTiming === "SCHEDULED"}
                  onClick={handleSelectScheduleLater}
                  title="Schedule for later"
                  text="Choose when professionals can see it."
                />
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Project start date" error={errors.jobDate}>
                <Input
                  type="date"
                  min={postingTiming === "SCHEDULED" ? tomorrow : today}
                  value={form.jobDate}
                  disabled={postingTiming === "TODAY"}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                />
              </Field>
              <Field label="Project end date" error={errors.deadline}>
                <Input
                  type="date"
                  min={form.jobDate || new Date().toISOString().slice(0, 10)}
                  value={form.deadline}
                  onChange={(e) => update("deadline", e.target.value)}
                />
                {form.timingType === "HOURLY" &&
                  Number(form.totalJobHours) > 0 &&
                  calculatedDays > 0 &&
                  form.deadline && (
                    <p className="mt-1.5 flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" />
                      Auto-calculated: {calculatedDays} {calculatedDays === 1 ? "day" : "days"} (
                      {Number(form.totalJobHours)}h ÷ {workPaceHours}h/day) from{" "}
                      {postingTiming === "SCHEDULED" ? "scheduled start date" : "today"}
                    </p>
                  )}
              </Field>
            </div>
          </div>
        )}
        {step === 2 && (
          <div className="space-y-6">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-foreground">Project Milestones</h2>
                <p className="text-sm text-muted-foreground">
                  Divide your project into payment milestones, or skip to use a single 100%
                  completion milestone.
                </p>
              </div>
              {form.milestones.length > 0 && (
                <div className="flex items-center gap-2 text-sm">
                  <span
                    className={`font-semibold px-2.5 py-1 rounded-full text-xs ${
                      isMilestoneExceeded
                        ? "bg-destructive/10 text-destructive border border-destructive/20"
                        : totalMilestonePercentage === 100
                          ? "bg-green-500/10 text-green-700 dark:text-green-400 border border-green-500/20"
                          : "bg-primary/10 text-primary border border-primary/20"
                    }`}
                  >
                    {isMilestoneExceeded
                      ? `Total: ${totalMilestonePercentage}% (Exceeds by ${totalMilestonePercentage - 100}%)`
                      : totalMilestonePercentage === 100
                        ? "100% Allocated"
                        : `${totalMilestonePercentage}% Allocated (${remainingMilestonePercentage}% unallocated)`}
                  </span>
                </div>
              )}
            </div>

            {form.milestones.length > 0 && (
              <div className="space-y-1.5">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full transition-all duration-300 ${
                      isMilestoneExceeded
                        ? "bg-destructive"
                        : totalMilestonePercentage === 100
                          ? "bg-green-600"
                          : "bg-primary"
                    }`}
                    style={{ width: `${Math.min(100, totalMilestonePercentage)}%` }}
                  />
                </div>
                {errors.milestones && (
                  <p className="text-xs text-destructive flex items-center gap-1 mt-1">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {errors.milestones}
                  </p>
                )}
              </div>
            )}

            {form.milestones.length > 0 && (
              <div className="rounded-xl border border-blue-500/20 bg-blue-50/50 dark:bg-blue-950/20 p-3.5 text-xs text-muted-foreground flex items-start gap-2.5">
                <Info className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    Milestone Rule: Minimum 1% per milestone (no 0% or empty space)
                  </p>
                  <p>
                    Every milestone must be set to at least <strong>1%</strong>. When you adjust one
                    milestone, the remaining percentage is automatically split evenly across the
                    other milestones without exceeding 100%.
                  </p>
                  {form.milestones.length === 3 && (
                    <p className="text-foreground/90 font-medium">
                      💡 Tip: With 3 milestones, the maximum for any single milestone is{" "}
                      <strong>98%</strong> (so the other 2 each have at least 1%). If you want to
                      allocate <strong>99%</strong> to the first milestone, delete the 3rd milestone
                      so only 2 milestones remain (e.g. 99% and 1%).
                    </p>
                  )}
                  {form.milestones.length > 3 && (
                    <p className="text-foreground/90 font-medium">
                      💡 Tip: With {form.milestones.length} milestones, the maximum for any single
                      milestone is <strong>{100 - (form.milestones.length - 1)}%</strong> so
                      remaining milestones each have at least 1%. To assign a higher percentage
                      (e.g. 99%), delete extra milestones.
                    </p>
                  )}
                  {form.milestones.length === 2 && (
                    <p className="text-foreground/90 font-medium">
                      💡 Tip: With 2 milestones, you can assign up to <strong>99%</strong> to the
                      first milestone, and the second milestone automatically becomes{" "}
                      <strong>1%</strong>.
                    </p>
                  )}
                </div>
              </div>
            )}

            {form.milestones.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-muted-foreground/20 p-6 text-center sm:p-8 bg-muted/30">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary mb-3">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold">Default 100% Milestone on Completion</h3>
                <p className="mt-1.5 text-sm text-muted-foreground max-w-md mx-auto">
                  If you don't need to split this job into multiple milestones, you can skip this
                  step. The platform will automatically create a single milestone of{" "}
                  <strong>100%</strong> released upon full project completion.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Button
                    type="button"
                    onClick={() => {
                      update("milestones", [
                        {
                          title: "Milestone 1: Project Kickoff & Initial Deliverable",
                          percentage: 50,
                          description: "",
                        },
                        {
                          title: "Milestone 2: Final Delivery & Handover",
                          percentage: 50,
                          description: "",
                        },
                      ]);
                    }}
                    variant="outline"
                    className="gap-2"
                  >
                    <Plus className="h-4 w-4" /> Add Custom Milestones
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {form.milestones.map((milestone, index) => {
                  const projectTotal =
                    form.timingType === "HOURLY"
                      ? hourlyProjectTotal
                      : Number(form.budgetMax || form.budgetMin) || null;
                  const estAmount = projectTotal
                    ? Math.round((projectTotal * (milestone.percentage || 0)) / 100)
                    : null;
                  return (
                    <div
                      key={index}
                      className="relative rounded-xl border bg-card p-4 sm:p-5 shadow-xs transition hover:border-muted-foreground/40 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-3 border-b pb-3">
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
                          onClick={() => removeMilestone(index)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                          title="Remove milestone"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <Field label="Milestone Title" error={errors[`milestone_${index}_title`]}>
                            <Input
                              value={milestone.title}
                              onChange={(e) => updateMilestone(index, "title", e.target.value)}
                              placeholder="e.g. Design & Planning Phase"
                              maxLength={160}
                            />
                          </Field>
                        </div>
                        <div>
                          <Field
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
                                placeholder="1"
                                className="pr-8"
                              />
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground font-medium pointer-events-none">
                                %
                              </span>
                            </div>
                            {form.milestones.length > 1 && (
                              <p className="mt-1 text-[11px] text-muted-foreground">
                                Min 1% · Max {getMaxPercentageForMilestone(form.milestones, index)}%
                              </p>
                            )}
                          </Field>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <Field label="Deliverables / Description (Optional)">
                            <Input
                              value={milestone.description || ""}
                              onChange={(e) => updateMilestone(index, "description", e.target.value)}
                              placeholder="Brief summary of deliverables for this milestone"
                              maxLength={500}
                            />
                          </Field>
                        </div>
                        <div>
                          <Field label="Validity">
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
                          </Field>
                        </div>
                      </div>
                    </div>
                  );
                })}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={addMilestone}
                      className="gap-1.5 font-semibold text-primary border-primary/30 hover:bg-primary/10"
                    >
                      <Plus className="h-4 w-4" /> Add Milestone
                    </Button>
                    {remainingMilestonePercentage > 0 && form.milestones.length > 0 && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={autoFillRemaining}
                        className="text-xs"
                      >
                        Auto-fill remaining ({remainingMilestonePercentage}%)
                      </Button>
                    )}
                    {form.milestones.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={splitMilestonesEvenly}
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
                    Reset to single 100% default
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
        {step === 3 && (
          <div className="space-y-5">
            <h2 className="text-lg font-bold tracking-tight text-foreground">What type of job is this?</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <Mode
                checked={form.workMode === "ON_SITE"}
                onClick={() => update("workMode", "ON_SITE")}
                title="On-site"
                text="A professional comes to the job location."
              />
              <Mode
                checked={form.workMode === "REMOTE"}
                onClick={() => update("workMode", "REMOTE")}
                title="Remote"
                text="The work can be completed remotely."
              />
              <Mode
                checked={form.workMode === "BOTH"}
                onClick={() => update("workMode", "BOTH")}
                title="Hybrid"
                text="A mix of remote and on-site work."
              />
            </div>
          </div>
        )}
        {step === 4 && (
          <div className="space-y-5">
            <h2 className="text-lg font-bold tracking-tight text-foreground">Where will the job take place?</h2>
            {form.workMode === "REMOTE" ? (
              <p className="rounded-lg bg-muted p-4 text-sm">
                This job is remote and does not need a physical location.
              </p>
            ) : (
              <>
                {locationOptions.length > 0 ? (
                  <div className="space-y-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label htmlFor="saved-job-location" className="text-sm font-medium">
                          Choose a saved location ({locationOptions.length} from profile)
                        </label>
                        <a
                          href="/client-profile"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-primary hover:underline font-medium"
                        >
                          Manage Profile Locations &rarr;
                        </a>
                      </div>
                      <select
                        id="saved-job-location"
                        value={activeSavedKey}
                        onChange={(event) => void chooseLocation(event.target.value)}
                        className="h-11 w-full rounded-md border border-input bg-background px-3 font-medium"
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
                    <div className="flex flex-wrap gap-2 pt-1">
                      {locationOptions.map((option) => {
                        const isSelected =
                          activeSavedKey === option.key ||
                          locationSearch.trim().toLowerCase() === option.address.toLowerCase();
                        return (
                          <button
                            key={option.key}
                            type="button"
                            onClick={() => void chooseLocation(option.key)}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-left text-xs sm:text-sm font-medium transition-colors ${
                              isSelected
                                ? "border-primary bg-primary/10 text-primary font-semibold ring-1 ring-primary"
                                : "border-input bg-background hover:border-primary/50 hover:bg-muted text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <MapPin className="size-3.5 shrink-0 text-primary" />
                            <span>{option.label}</span>
                            {option.isDefault && (
                              <span className="rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                                Default
                              </span>
                            )}
                            <span className="max-w-[200px] truncate text-xs opacity-75 sm:max-w-xs">
                              ({option.address})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <MapPin className="size-4 text-muted-foreground shrink-0" />
                      <span>No saved addresses found in your profile yet.</span>
                    </div>
                    <a
                      href="/client-profile"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-primary hover:underline shrink-0"
                    >
                      Add saved locations in Profile &rarr;
                    </a>
                  </div>
                )}
                <div
                  className={
                    errors.locationMap ? "rounded-lg border border-destructive p-2" : ""
                  }
                >
                  <AddressMapPicker
                    id="job-location"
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
                  <Field label="State">
                    <Input
                      value={form.locationState}
                      readOnly
                      disabled
                      placeholder="State will be auto-selected from map"
                      className="h-10 rounded-md bg-muted/40 text-sm"
                    />
                  </Field>
                  <Field label="City">
                    <Input
                      value={form.locationDistrict}
                      readOnly
                      disabled
                      placeholder="City will be auto-selected from map"
                      className="h-10 rounded-md bg-muted/40 text-sm"
                    />
                  </Field>
                </div>
                <Field label="Enter address manually" error={errors.locationAddress}>
                  <Input
                    value={form.locationAddress}
                    onChange={(e) => {
                      update("locationAddress", e.target.value);
                    }}
                    placeholder="Enter the complete address manually"
                  />
                </Field>
              </>
            )}
          </div>
        )}
        {step === 5 && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight text-foreground">Review your job</h2>
              <span className="text-xs text-muted-foreground">Verify details before posting</span>
            </div>

            <ReviewSection title="Scope & attachments" onEdit={() => setStep(0)}>
              <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                <ReviewField
                  label="Title"
                  value={capitalizeWords(form.title) || "Not set"}
                  className="sm:col-span-2"
                />
                <ReviewField
                  label="Service type"
                  value={
                    segment
                      ? segmentOptions.find((s) => s[0] === segment)?.[1] || capitalizeWords(segment)
                      : "Not set"
                  }
                />
                <ReviewField
                  label="Category"
                  value={form.category ? capitalizeWords(form.category) : "Not set"}
                />
                <ReviewField
                  label="Description"
                  value={capitalizeFirst(form.description) || "Not set"}
                  className="sm:col-span-2 line-clamp-3"
                />
                {form.attachments.length > 0 ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted-foreground">
                      Documents &amp; media ({form.attachments.length})
                    </dt>
                    <dd className="mt-1 flex flex-wrap gap-1.5">
                      {form.attachments.map((att, idx) => (
                        <span
                          key={`${att.fileName}-${idx}`}
                          className="inline-flex max-w-[220px] truncate rounded-md border bg-muted/40 px-2 py-0.5 text-xs font-medium text-foreground"
                          title={att.fileName}
                        >
                          {att.fileName}
                        </span>
                      ))}
                    </dd>
                  </div>
                ) : null}
              </div>
            </ReviewSection>

            <ReviewSection title="Budget & schedule" onEdit={() => setStep(1)}>
              <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-3">
                <ReviewField
                  label="Budget"
                  value={
                    form.timingType === "HOURLY"
                      ? `${money(form.hourlyRate === "" ? null : Number(form.hourlyRate))}/hr × ${form.totalJobHours || "0"}h = ${money(hourlyProjectTotal)}`
                      : `${money(form.budgetMin === "" ? null : Number(form.budgetMin))} – ${money(form.budgetMax === "" ? null : Number(form.budgetMax))}`
                  }
                  className="sm:col-span-2"
                />
                <ReviewField
                  label="Payment"
                  value={form.paymentMethod === "OFFLINE" ? "Offline payment" : "Wallet payment"}
                />
                <ReviewField
                  label="Urgency"
                  value={{ HIGH: "Urgent", MEDIUM: "Soon", LOW: "Flexible" }[form.urgency]}
                />
                <ReviewField
                  label="Posting date"
                  value={postingTiming === "TODAY" ? "Today" : form.jobDate || "Not set"}
                />
                <ReviewField
                  label="End date"
                  value={
                    form.deadline
                      ? form.timingType === "HOURLY" &&
                        Number(form.totalJobHours) > 0 &&
                        calculatedDays > 0
                        ? `${form.deadline} (${calculatedDays} ${calculatedDays === 1 ? "day" : "days"})`
                        : form.deadline
                      : "Not set"
                  }
                />
              </div>
            </ReviewSection>

            <ReviewSection title="Milestones" onEdit={() => setStep(2)}>
              {form.milestones.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {form.milestones.map((m, idx) => {
                    const milestonePercent = Number(m.percentage) || 0;
                    const budgetTotal =
                      form.timingType === "HOURLY" ? hourlyProjectTotal : Number(form.budgetMax);
                    const amountText = budgetTotal
                      ? ` • ₹${Math.round((budgetTotal * milestonePercent) / 100).toLocaleString("en-IN")}`
                      : "";
                    const validityLabel = m.validityDays ? `${m.validityDays}d validity` : "Instant";
                    return (
                      <div
                        key={`${m.title}-${idx}`}
                        className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold text-foreground">
                          <span className="truncate">
                            {idx + 1}. {capitalizeWords(m.title)}
                          </span>
                          <span className="shrink-0 text-primary">
                            {m.percentage}%{amountText}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {validityLabel}
                          {m.description ? ` — ${capitalizeFirst(m.description)}` : ""}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm font-medium text-foreground">
                  Default: 100% on Project Completion
                </p>
              )}
            </ReviewSection>

            <ReviewSection
              title="Work mode & location"
              actions={
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Edit type
                  </button>
                  {form.workMode !== "REMOTE" && (
                    <button
                      type="button"
                      onClick={() => setStep(4)}
                      className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                    >
                      Edit location
                    </button>
                  )}
                </div>
              }
            >
              <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                <ReviewField
                  label="Job type"
                  value={{ ON_SITE: "On-site", REMOTE: "Remote", BOTH: "Hybrid" }[form.workMode]}
                />
                {form.workMode !== "REMOTE" && (
                  <ReviewField label="Location" value={formatJobLocationSummary(form)} />
                )}
              </div>
            </ReviewSection>
          </div>
        )}
        {message && (
          <p
            role="status"
            className={`mt-5 text-sm ${message.includes("saved") ? "text-green-700" : "text-destructive"}`}
          >
            {message}
          </p>
        )}
        <div className="mt-7 flex flex-wrap justify-between gap-3 border-t pt-5">
          <div>
            {step > 0 && (
              <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
                Back
              </Button>
            )}
          </div>
          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={saving || filesUploading}
              onClick={() => void save("draft")}
            >
              {saving ? "Saving..." : filesUploading ? "Uploading files..." : "Save draft"}
            </Button>
            {step < 5 ? (
              <Button
                type="button"
                disabled={filesUploading}
                onClick={() => {
                  if (clientCheck()) {
                    setStep(step + 1);
                    setMaxStep((prev) => Math.max(prev, step + 1));
                  }
                }}
              >
                {filesUploading ? "Uploading..." : "Continue"}
              </Button>
            ) : (
              <Button
                type="button"
                disabled={saving || filesUploading}
                onClick={() => void save("publish")}
              >
                {saving ? "Posting..." : "Post job"}
              </Button>
            )}
          </div>
        </div>
          </section>
        </div>

        {/* Right Column: Persistent Instructions Card Across All Steps */}
        <aside className="space-y-4 min-w-0 md:sticky md:top-6 md:col-span-5 lg:col-span-4">
          <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-3 border-b pb-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Lightbulb className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-semibold text-foreground">Posting instructions</h3>
                <p className="text-xs text-muted-foreground">5 topics for faster, better proposals</p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {postingInstructions.map((item) => {
                const isCurrent = step === item.stepIndex;
                const isCompleted = step > item.stepIndex;
                const reachable = item.stepIndex <= maxStep;

                return (
                  <button
                    key={item.title}
                    type="button"
                    disabled={!reachable}
                    onClick={() => {
                      if (reachable && !isCurrent) setStep(item.stepIndex);
                    }}
                    className={`w-full rounded-xl border p-3.5 text-left transition-all ${
                      isCurrent
                        ? "border-primary/50 bg-primary/5 ring-1 ring-primary/20 shadow-xs"
                        : reachable
                          ? isCompleted
                            ? "border-muted bg-muted/20 hover:border-primary/40 hover:bg-muted/40 cursor-pointer"
                            : "border-border/60 bg-background/50 hover:border-primary/40 hover:bg-muted/30 cursor-pointer"
                          : "border-border/60 bg-background/50 opacity-75 cursor-not-allowed"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                            isCurrent
                              ? "bg-primary text-primary-foreground"
                              : isCompleted
                                ? "bg-emerald-600 text-white dark:bg-emerald-500"
                                : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {isCompleted ? <Check className="h-3.5 w-3.5" /> : item.stepIndex + 1}
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            isCurrent ? "text-primary" : "text-foreground"
                          }`}
                        >
                          {item.title}
                        </span>
                      </div>
                      {isCurrent && (
                        <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                          Current step
                        </span>
                      )}
                    </div>
                    <p className="mt-2 pl-[34px] text-xs leading-relaxed text-muted-foreground">
                      {item.detail}
                    </p>
                  </button>
                );
              })}
            </div>

            {step === 5 && (
              <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-3.5 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5 font-semibold text-primary">
                  <Sparkles className="size-4" />
                  Final verification
                </div>
                <p className="mt-1 leading-relaxed">
                  Review all job parameters carefully before publishing. Once posted, qualified professionals in your area can inspect the scope and submit quotes.
                </p>
              </div>
            )}

            <div className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>100% Escrow protected</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-emerald-950/70 dark:text-emerald-400/80">
                Funds for milestones are held safely in escrow and are released only when you inspect and approve the completed work.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
function Field({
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
        className={`mt-2 ${
          error
            ? "[&_input]:border-destructive [&_input]:placeholder:text-destructive/60 [&_input]:focus-visible:ring-destructive/30 [&_textarea]:border-destructive [&_textarea]:placeholder:text-destructive/60 [&_textarea]:focus-visible:ring-destructive/30 [&_select]:border-destructive"
            : ""
        }`}
      >
        {children}
      </div>
      {error && <span className="mt-1 block text-sm font-medium text-destructive">{error}</span>}
    </label>
  );
}
function Choice({
  checked,
  onClick,
  label,
}: {
  checked: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border px-4 py-2 text-sm ${checked ? "border-primary bg-primary/5 text-primary" : "border-input"}`}
    >
      {checked ? "●" : "○"} {label}
    </button>
  );
}
function Mode({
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
      className={`rounded-xl border p-4 text-left ${checked ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-input hover:border-primary"}`}
    >
      <span className="block font-semibold">
        {checked ? "●" : "○"} {title}
      </span>
      <span className="mt-2 block text-sm text-muted-foreground">{text}</span>
    </button>
  );
}
function ReviewSection({
  title,
  onEdit,
  actions,
  children,
}: {
  title: string;
  onEdit?: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border/80 bg-muted/15 p-3.5 sm:p-4">
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-border/60 pb-2">
        <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
        {actions ??
          (onEdit ? (
            <button
              type="button"
              onClick={onEdit}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Edit
            </button>
          ) : null)}
      </div>
      {children}
    </div>
  );
}

function ReviewField({
  label,
  value,
  className = "",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`.trim()}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap text-sm font-medium text-foreground break-words">
        {value}
      </dd>
    </div>
  );
}
