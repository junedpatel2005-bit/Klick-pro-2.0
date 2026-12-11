"use client";

import Link from "next/link";
import { AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DashboardReminderBanner({
  title,
  description,
  actionHref,
  actionLabel,
  dismissLabel,
  onDismiss,
}: {
  title: string;
  description: string;
  actionHref: string;
  actionLabel: string;
  dismissLabel: string;
  onDismiss: () => void;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/90 p-4 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-500/20 text-amber-800 dark:text-amber-300">
          <AlertCircle className="h-4 w-4" />
        </div>
        <div>
          <p className="text-sm font-semibold">{title}</p>
          <p className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-300/80">{description}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button asChild size="sm" className="bg-amber-600 font-semibold text-white hover:bg-amber-700">
          <Link href={actionHref}>{actionLabel}</Link>
        </Button>
        <button
          type="button"
          aria-label={dismissLabel}
          onClick={onDismiss}
          className="rounded-lg p-1.5 text-amber-800 hover:bg-amber-200 dark:text-amber-300 dark:hover:bg-amber-800/40"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
