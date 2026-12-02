"use client";

import { useMemo } from "react";
import { Clock, Minus, Plus } from "lucide-react";

function getLocalTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseYmdUtcMs(ymd: string): number | null {
  const parts = ymd.slice(0, 10).split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) return null;
  return Date.UTC(year, month - 1, day);
}

function addDaysToYmd(baseYmd: string, daysToAdd: number): string {
  const ms = parseYmdUtcMs(baseYmd);
  if (ms === null) return baseYmd;
  const target = new Date(ms + daysToAdd * 86_400_000);
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, "0");
  const d = String(target.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDurationToDays(duration: string | null | undefined): number | null {
  if (!duration) return null;
  const trimmed = duration.trim().toLowerCase();
  if (!trimmed) return null;
  const dayMatch = trimmed.match(/^(\d+)\s*day/);
  if (dayMatch?.[1]) return Math.max(1, Number(dayMatch[1]));
  const weekMatch = trimmed.match(/^(\d+)\s*week/);
  if (weekMatch?.[1]) return Math.max(1, Number(weekMatch[1]) * 7);
  const monthMatch = trimmed.match(/^(\d+)\s*month/);
  if (monthMatch?.[1]) return Math.max(1, Number(monthMatch[1]) * 30);
  const numMatch = trimmed.match(/^(\d+)$/);
  if (numMatch?.[1]) return Math.max(1, Number(numMatch[1]));
  return null;
}

export function formatDaysDuration(days: number): string {
  const normalized = Math.max(1, Math.round(days));
  return `${normalized} ${normalized === 1 ? "day" : "days"}`;
}

export function formatDeliveryDateLabel(
  duration: string | null | undefined,
  fallbackDeadline?: string | null,
): string | null {
  const todayStr = getLocalTodayStr();
  const days = parseDurationToDays(duration);
  const ymd =
    days !== null
      ? addDaysToYmd(todayStr, days)
      : fallbackDeadline
        ? fallbackDeadline.slice(0, 10)
        : null;
  if (!ymd) return null;
  const ms = parseYmdUtcMs(ymd);
  if (ms === null) return null;
  return new Date(ms).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function buildProposalMessageTemplate({
  jobTitle,
  timingType,
  price,
  hourlyRate,
  totalJobHours,
  duration,
  clientDeadline,
}: {
  jobTitle?: string | null;
  timingType?: string | null;
  price?: number | null;
  hourlyRate?: number | null;
  totalJobHours?: number | null;
  duration?: string | null;
  clientDeadline?: string | null;
}): string {
  const days = parseDurationToDays(duration);
  const dateLabel = formatDeliveryDateLabel(duration, clientDeadline);
  const isHourly = timingType === "HOURLY";
  const hasHourly =
    isHourly &&
    typeof hourlyRate === "number" &&
    Number.isFinite(hourlyRate) &&
    hourlyRate > 0 &&
    typeof totalJobHours === "number" &&
    Number.isFinite(totalJobHours) &&
    totalJobHours > 0;
  const hasPrice = typeof price === "number" && Number.isFinite(price) && price > 0;

  const subject = jobTitle?.trim() ? `your "${jobTitle.trim()}" project` : "this project";
  const priceText = hasHourly
    ? `at ₹${hourlyRate.toLocaleString("en-IN")}/hr for ${totalJobHours} hours (total ₹${(hourlyRate * totalJobHours).toLocaleString("en-IN")})`
    : hasPrice
      ? `for ₹${price.toLocaleString("en-IN")}`
      : "at your agreed budget";

  const timingText =
    dateLabel && days !== null
      ? `by ${dateLabel} (${days} ${days === 1 ? "day" : "days"})`
      : dateLabel
        ? `by ${dateLabel}`
        : days !== null
          ? `within ${days} ${days === 1 ? "day" : "days"}`
          : "on schedule";

  return `Hi, I would be glad to complete ${subject} ${priceText} with estimated delivery ${timingText}. I will ensure quality work and timely updates throughout.`;
}

/**
 * Displays a delivery date picker on top ("up") and automatically shows the
 * calculated day count underneath ("down"), keeping `"X days"` string output
 * compatible with proposal, negotiation, and hire APIs.
 */
export function DeliveryDateField({
  label = "Estimated Delivery Date",
  required = true,
  value,
  onChange,
  clientDeadline,
  hasError = false,
}: {
  label?: string;
  required?: boolean;
  value: string;
  onChange: (nextDuration: string) => void;
  clientDeadline?: string | null;
  hasError?: boolean;
}) {
  const todayStr = useMemo(() => getLocalTodayStr(), []);
  const todayUtcMs = useMemo(() => parseYmdUtcMs(todayStr) ?? Date.now(), [todayStr]);

  const parsedDays = useMemo(() => parseDurationToDays(value), [value]);

  const selectedDateStr = useMemo(() => {
    if (parsedDays !== null) {
      return addDaysToYmd(todayStr, parsedDays);
    }
    if (clientDeadline) {
      const deadlineYmd = clientDeadline.slice(0, 10);
      const deadlineMs = parseYmdUtcMs(deadlineYmd);
      if (deadlineMs !== null && deadlineMs >= todayUtcMs) {
        return deadlineYmd;
      }
    }
    return "";
  }, [parsedDays, todayStr, clientDeadline, todayUtcMs]);

  const computedDays = useMemo(() => {
    if (!selectedDateStr) return parsedDays;
    const pickedMs = parseYmdUtcMs(selectedDateStr);
    if (pickedMs === null) return parsedDays;
    const diff = Math.round((pickedMs - todayUtcMs) / 86_400_000);
    return Math.max(1, diff);
  }, [selectedDateStr, todayUtcMs, parsedDays]);

  const deadlineComparison = useMemo(() => {
    if (!clientDeadline || !selectedDateStr) return null;
    const deadlineYmd = clientDeadline.slice(0, 10);
    const deadlineMs = parseYmdUtcMs(deadlineYmd);
    const pickedMs = parseYmdUtcMs(selectedDateStr);
    if (deadlineMs === null || pickedMs === null) return null;
    const formatted = new Date(deadlineMs).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
    const diffDays = Math.round((pickedMs - deadlineMs) / 86_400_000);
    if (diffDays === 0) return `Matches client's deadline (${formatted})`;
    if (diffDays < 0) {
      const earlier = Math.abs(diffDays);
      return `${earlier} ${earlier === 1 ? "day" : "days"} earlier than client's deadline (${formatted})`;
    }
    return `${diffDays} ${diffDays === 1 ? "day" : "days"} after client's deadline (${formatted})`;
  }, [clientDeadline, selectedDateStr]);

  const commitDate = (nextYmd: string) => {
    if (!nextYmd) {
      onChange("");
      return;
    }
    const pickedMs = parseYmdUtcMs(nextYmd);
    if (pickedMs === null) return;
    const diff = Math.max(1, Math.round((pickedMs - todayUtcMs) / 86_400_000));
    onChange(formatDaysDuration(diff));
  };

  const adjustDays = (delta: number) => {
    const base = computedDays ?? 1;
    const nextDays = Math.max(1, base + delta);
    onChange(formatDaysDuration(nextDays));
  };

  return (
    <div>
      <label className="text-xs font-semibold text-foreground block mb-1.5">
        {label} {required && <span className="text-destructive">*</span>}
      </label>

      {/* Date Picker Up */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => adjustDays(-1)}
          disabled={(computedDays ?? 1) <= 1}
          title="1 day earlier"
          aria-label="Decrease delivery days by 1"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-input bg-background text-muted-foreground transition hover:border-primary/50 hover:text-foreground disabled:opacity-40"
        >
          <Minus className="h-4 w-4" />
        </button>

        <div className="flex-1">
          <input
            type="date"
            min={todayStr}
            value={selectedDateStr}
            onChange={(event) => commitDate(event.target.value)}
            className={`h-10 w-full rounded-xl border bg-background px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              hasError ? "!border-destructive" : "border-input"
            }`}
          />
        </div>

        <button
          type="button"
          onClick={() => adjustDays(1)}
          title="1 day later"
          aria-label="Increase delivery days by 1"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-input bg-background text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {/* Days Shown Down */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Clock className="h-3.5 w-3.5 text-primary" />
          {computedDays !== null ? (
            <>
              Estimated Duration:{" "}
              <span className="rounded-md bg-primary/10 px-2 py-0.5 font-bold text-primary">
                {computedDays} {computedDays === 1 ? "day" : "days"}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground font-normal">
              Pick a delivery date above to calculate days
            </span>
          )}
        </span>
        {deadlineComparison && (
          <span className="text-[11px] text-muted-foreground">{deadlineComparison}</span>
        )}
      </div>
    </div>
  );
}
