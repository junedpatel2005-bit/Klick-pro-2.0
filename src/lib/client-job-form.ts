import { capitalizeWords } from "@/lib/utils";

export type JobFormMilestone = {
  id?: number;
  title: string;
  percentage: number | "";
  description?: string;
  validityDays?: number;
};

export type JobFormAttachment = {
  id?: number;
  storedFileId: number;
  fileName: string;
  fileType: string | null;
  fileSize: number | null;
  previewUrl: string | null;
  isDraftUpload?: boolean;
};

export type JobFormState = {
  title: string;
  category: string;
  description: string;
  timingType: "FIXED" | "HOURLY";
  paymentMethod: "WALLET" | "OFFLINE";
  budgetMin: string;
  budgetMax: string;
  hourlyRate: string;
  totalJobHours: string;
  urgency: "LOW" | "MEDIUM" | "HIGH";
  jobDate: string;
  deadline: string;
  workMode: "ON_SITE" | "REMOTE" | "BOTH";
  locationLabel: string;
  locationAddress: string;
  locationState: string;
  locationDistrict: string;
  locationLat: number | null;
  locationLng: number | null;
  attachments: JobFormAttachment[];
  milestones: JobFormMilestone[];
};

export type PostingTiming = "TODAY" | "SCHEDULED";

export type SavedJobLocation = {
  id: number;
  label: string;
  address: string;
  isPrimary: boolean;
};

export const emptyJobForm: JobFormState = {
  title: "",
  category: "",
  description: "",
  timingType: "FIXED",
  paymentMethod: "WALLET",
  budgetMin: "",
  budgetMax: "",
  hourlyRate: "",
  totalJobHours: "",
  urgency: "MEDIUM",
  jobDate: "",
  deadline: "",
  workMode: "ON_SITE",
  locationLabel: "",
  locationAddress: "",
  locationState: "",
  locationDistrict: "",
  locationLat: null,
  locationLng: null,
  attachments: [],
  milestones: [],
};

export const segmentOptions: [string, string][] = [
  ["RESIDENTIAL", "Residential"],
  ["COMMERCIAL", "Commercial"],
  ["INDUSTRIAL", "Industrial"],
  ["HEALTH_CARE", "Health Care"],
  ["PERSONAL_CARE", "Personal Care & Home Services"],
  ["EDUCATION", "Education"],
];

export const asJobDate = (value: string | Date | null | undefined): string =>
  value ? new Date(value).toISOString().slice(0, 10) : "";

export const formatJobMoney = (value: number | null | undefined): string =>
  value == null ? "Not set" : `₹${value.toLocaleString("en-US")}`;

export const HOURS_PER_WORK_DAY = 8;

export function calculateDaysFromHours(
  hours: number,
  pace: number = HOURS_PER_WORK_DAY,
): number {
  if (!Number.isFinite(hours) || hours <= 0 || pace <= 0) return 0;
  return Math.max(1, Math.ceil(hours / pace));
}

export function computeDeadlineDate(
  startDateStr: string,
  hours: number,
  pace: number = HOURS_PER_WORK_DAY,
): string {
  const days = calculateDaysFromHours(hours, pace);
  if (days <= 0 || !startDateStr) return "";
  const parts = startDateStr.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) return "";
  const d = new Date(year, month - 1, day);
  d.setDate(d.getDate() + days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function rebalanceMilestones(milestones: JobFormMilestone[]): JobFormMilestone[] {
  if (milestones.length === 0) return milestones;
  const base = Math.floor(100 / milestones.length);
  const remainder = 100 % milestones.length;
  return milestones.map((milestone, index) => ({
    ...milestone,
    percentage: base + (index < remainder ? 1 : 0),
  }));
}

export function getMaxPercentageForMilestone(
  milestones: JobFormMilestone[],
  index: number,
): number {
  const n = milestones.length;
  if (n <= 1) return 100;
  const isLast = index === n - 1;
  let priorSum = 0;
  if (!isLast) {
    for (let i = 0; i < index; i++) {
      const m = milestones[i];
      if (m) {
        priorSum += Math.max(1, Number(m.percentage) || 1);
      }
    }
  }
  const k = isLast ? n - 1 : n - 1 - index;
  const minNeededForOthers = k * 1;
  return isLast
    ? Math.max(1, 100 - minNeededForOthers)
    : Math.max(1, 100 - priorSum - minNeededForOthers);
}

export function distributeMilestonePercentages(
  milestones: JobFormMilestone[],
  editedIndex: number,
  newPercentage: number,
): JobFormMilestone[] {
  const n = milestones.length;
  if (n <= 1) {
    return milestones.map((m, i) => (i === editedIndex ? { ...m, percentage: 100 } : m));
  }

  const isLast = editedIndex === n - 1;
  let priorSum = 0;
  if (!isLast) {
    for (let i = 0; i < editedIndex; i++) {
      const m = milestones[i];
      if (m) {
        priorSum += Math.max(1, Number(m.percentage) || 1);
      }
    }
  }

  const targetIndices: number[] = [];
  if (!isLast) {
    for (let i = editedIndex + 1; i < n; i++) {
      targetIndices.push(i);
    }
  } else {
    for (let i = 0; i < n - 1; i++) {
      targetIndices.push(i);
    }
  }

  const k = targetIndices.length;
  const minNeededForOthers = k * 1;
  const maxAllowed = isLast
    ? Math.max(1, 100 - minNeededForOthers)
    : Math.max(1, 100 - priorSum - minNeededForOthers);

  const clampedVal = Math.min(maxAllowed, Math.max(1, newPercentage));

  const result = milestones.map((m, i) =>
    i === editedIndex ? { ...m, percentage: clampedVal } : { ...m },
  );

  const fixedSum = isLast ? clampedVal : priorSum + clampedVal;
  const remaining = Math.max(k, 100 - fixedSum);

  if (k > 0) {
    const base = Math.floor(remaining / k);
    const remainder = remaining % k;
    targetIndices.forEach((targetIdx, mIdx) => {
      const item = result[targetIdx];
      if (item) {
        result[targetIdx] = {
          ...item,
          percentage: Math.max(1, base + (mIdx < remainder ? 1 : 0)),
        };
      }
    });
  }

  return result;
}

export function addJobMilestone(milestones: JobFormMilestone[]): JobFormMilestone[] {
  const nextIndex = milestones.length + 1;
  const currentSum = milestones.reduce((acc, m) => acc + (Number(m.percentage) || 0), 0);
  const remainingPct = Math.max(0, 100 - currentSum);

  if (remainingPct > 0) {
    return [
      ...milestones,
      {
        title: `Milestone ${nextIndex}`,
        percentage: remainingPct,
        description: "",
        validityDays: 0,
      },
    ];
  }
  return rebalanceMilestones([
    ...milestones,
    {
      title: `Milestone ${nextIndex}`,
      percentage: 0,
      description: "",
      validityDays: 0,
    },
  ]);
}

export function removeJobMilestone(
  milestones: JobFormMilestone[],
  index: number,
): JobFormMilestone[] {
  const next = milestones.filter((_, i) => i !== index);
  if (next.length === 0) return [];
  if (next.length === 1) {
    const first = next[0];
    return first ? [{ ...first, percentage: 100 }] : [];
  }
  const currentSum = next.reduce((sum, m) => sum + Math.max(1, Number(m.percentage) || 1), 0);
  const diff = 100 - currentSum;
  if (diff > 0) {
    return next.map((m, i) =>
      i === 0 ? { ...m, percentage: Math.max(1, (Number(m.percentage) || 1) + diff) } : m,
    );
  }
  return rebalanceMilestones(next);
}

export type ApiJobRecord = {
  id: number;
  status?: string | null;
  title?: string | null;
  category?: string | null;
  categorySegment?: string | null;
  description?: string | null;
  timingType?: string | null;
  paymentMethod?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  hourlyRate?: number | null;
  totalJobHours?: number | null;
  urgency?: "LOW" | "MEDIUM" | "HIGH" | null;
  jobDate?: string | Date | null;
  deadline?: string | Date | null;
  workMode?: "ON_SITE" | "REMOTE" | "BOTH" | null;
  locationLabel?: string | null;
  locationAddress?: string | null;
  locationState?: string | null;
  locationDistrict?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
  attachments?: Array<{
    id?: number;
    storedFileId?: number | null;
    fileName?: string | null;
    fileType?: string | null;
    fileSize?: number | null;
    previewUrl?: string | null;
  }>;
  milestones?: Array<{
    id?: number;
    title?: string | null;
    percentage?: number | null;
    description?: string | null;
    validityDays?: number | null;
  }>;
};

export function mapApiJobToFormState(
  job: ApiJobRecord,
  today: string,
): { form: JobFormState; postingTiming: PostingTiming; segment: string } {
  const jobDateStr = asJobDate(job.jobDate) || today;
  const postingTiming: PostingTiming =
    job.jobDate && asJobDate(job.jobDate) > today ? "SCHEDULED" : "TODAY";

  return {
    segment: job.categorySegment ?? "",
    postingTiming,
    form: {
      title: job.title ?? "",
      category: job.category ?? "",
      description: job.description ?? "",
      timingType: job.timingType === "HOURLY" ? "HOURLY" : "FIXED",
      paymentMethod: job.paymentMethod === "OFFLINE" ? "OFFLINE" : "WALLET",
      budgetMin: job.budgetMin?.toString() ?? "",
      budgetMax: job.budgetMax?.toString() ?? "",
      hourlyRate: job.hourlyRate?.toString() ?? "",
      totalJobHours: job.totalJobHours?.toString() ?? "",
      urgency: job.urgency === "HIGH" || job.urgency === "LOW" ? job.urgency : "MEDIUM",
      jobDate: jobDateStr,
      deadline: asJobDate(job.deadline),
      workMode:
        job.workMode === "REMOTE" || job.workMode === "BOTH" ? job.workMode : "ON_SITE",
      locationLabel: job.locationLabel ?? "",
      locationAddress: job.locationAddress ?? "",
      locationState: job.locationState ?? "",
      locationDistrict: job.locationDistrict ?? "",
      locationLat: job.locationLat ?? null,
      locationLng: job.locationLng ?? null,
      attachments: Array.isArray(job.attachments)
        ? job.attachments
            .filter((att) => Boolean(att.fileName) && typeof att.storedFileId === "number")
            .map((att) => ({
              id: att.id,
              storedFileId: att.storedFileId!,
              fileName: att.fileName ?? "attachment",
              fileType: att.fileType ?? null,
              fileSize: att.fileSize ?? null,
              previewUrl: att.previewUrl ?? `/api/marketplace/job-files/${att.storedFileId}`,
              isDraftUpload: false,
            }))
        : [],
      milestones: Array.isArray(job.milestones)
        ? job.milestones.map((m) => ({
            id: m.id,
            title: m.title ?? "",
            percentage: m.percentage ?? 100,
            description: m.description ?? "",
            validityDays: m.validityDays ?? 0,
          }))
        : [],
    },
  };
}

export function computeHourlyProjectTotal(hourlyRateRaw: string, totalHoursRaw: string): number | null {
  const hourlyRate = Number(hourlyRateRaw);
  const totalJobHours = Number(totalHoursRaw);
  return Number.isFinite(hourlyRate) &&
    Number.isFinite(totalJobHours) &&
    hourlyRate > 0 &&
    totalJobHours > 0
    ? hourlyRate * totalJobHours
    : null;
}

export function buildJobSavePayload(
  form: JobFormState,
  hourlyProjectTotal: number | null,
  mode: "draft" | "publish",
  status?: "OPEN",
) {
  return {
    ...form,
    budgetMin:
      form.timingType === "HOURLY"
        ? hourlyProjectTotal
        : form.budgetMin === ""
          ? null
          : Number(form.budgetMin),
    budgetMax:
      form.timingType === "HOURLY"
        ? hourlyProjectTotal
        : form.budgetMax === ""
          ? null
          : Number(form.budgetMax),
    hourlyRate: form.hourlyRate === "" ? null : Number(form.hourlyRate),
    totalJobHours: form.totalJobHours === "" ? null : Number(form.totalJobHours),
    jobDate: form.jobDate || null,
    deadline: form.deadline || null,
    locationLabel: form.locationLabel || null,
    locationAddress: form.locationAddress || null,
    attachmentIds: form.attachments
      .map((att) => att.storedFileId)
      .filter((id): id is number => typeof id === "number" && id > 0),
    milestones: form.milestones
      .filter((m) => m.title.trim())
      .map((m) => ({
        title: m.title.trim(),
        percentage: Number(m.percentage) || 100,
        description: m.description?.trim() || null,
        validityDays: Number(m.validityDays) || 0,
      })),
    ...(status ? { status } : {}),
    mode,
  };
}

export function validateJobStep(
  step: number,
  form: JobFormState,
  postingTiming: PostingTiming,
  today: string,
): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 0) {
    if (!form.title.trim()) e.title = "Enter a job title.";
    if (!form.category) e.category = "Choose a category.";
    if (!form.description.trim()) e.description = "Describe the work needed.";
  }
  if (step === 1) {
    if (postingTiming === "SCHEDULED" && (!form.jobDate || form.jobDate <= today))
      e.jobDate = "Choose a future date for a scheduled job.";
    if (form.timingType === "HOURLY" && !form.hourlyRate) e.hourlyRate = "Enter an hourly rate.";
    if (form.timingType === "HOURLY" && !form.totalJobHours)
      e.totalJobHours = "Enter the total job hours.";
    if (form.timingType === "FIXED" && (!form.budgetMin || !form.budgetMax))
      e.budgetMin = "Enter a budget range.";
    if (form.budgetMin && form.budgetMax && Number(form.budgetMin) > Number(form.budgetMax))
      e.budgetMax = "Maximum budget must be at least the minimum.";
    if (!form.deadline) e.deadline = "Choose a deadline.";
    if (form.jobDate && form.deadline && form.deadline < form.jobDate)
      e.deadline = "Deadline cannot be before the preferred job date.";
  }
  if (step === 2) {
    if (form.milestones.length > 0) {
      const total = form.milestones.reduce((acc, m) => acc + (Number(m.percentage) || 0), 0);
      if (total > 100) {
        e.milestones = `Total percentage of all milestones must not exceed 100% (currently ${total}%).`;
      }
      form.milestones.forEach((m, i) => {
        if (!m.title.trim()) {
          e[`milestone_${i}_title`] = "Enter a title for this milestone.";
        }
        if (!m.percentage || m.percentage <= 0 || m.percentage > 100) {
          e[`milestone_${i}_percentage`] = "Percentage must be between 1% and 100%.";
        }
      });
    }
  }
  if (step === 4 && form.workMode !== "REMOTE") {
    if (form.locationLat === null || form.locationLng === null) {
      e.locationMap =
        "Select a location from the search results or drop a pin on the map so professionals can find you nearby.";
    }
    if (!form.locationAddress.trim()) {
      e.locationAddress = "You have to enter the complete address manually.";
    }
  }
  return e;
}

export function validateAllJobSections(
  form: JobFormState,
  postingTiming: PostingTiming,
  today: string,
): { errors: Record<string, string>; firstErrorSection: string | null } {
  const s0 = validateJobStep(0, form, postingTiming, today);
  const s1 = validateJobStep(1, form, postingTiming, today);
  const s2 = validateJobStep(2, form, postingTiming, today);
  const s4 = validateJobStep(4, form, postingTiming, today);

  const firstErrorSection =
    Object.keys(s0).length > 0
      ? "edit-sec-details"
      : Object.keys(s1).length > 0
        ? "edit-sec-budget"
        : Object.keys(s2).length > 0
          ? "edit-sec-milestones"
          : Object.keys(s4).length > 0
            ? "edit-sec-location"
            : null;

  return {
    errors: { ...s0, ...s1, ...s2, ...s4 },
    firstErrorSection,
  };
}

/**
 * Formats the location summary for job review views using City and State,
 * falling back to the address text only when neither city nor state is set.
 */
export function formatJobLocationSummary(
  form: {
    locationDistrict?: string | null;
    locationState?: string | null;
    locationAddress?: string | null;
    workMode?: string | null;
  },
  fallback = "Not set",
): string {
  if (form.workMode === "REMOTE") return "Remote";
  const area = [form.locationDistrict, form.locationState]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .map((part) => capitalizeWords(part))
    .join(", ");
  if (area) return area;
  const addr = form.locationAddress?.trim() ?? "";
  return addr ? capitalizeWords(addr) : fallback;
}
