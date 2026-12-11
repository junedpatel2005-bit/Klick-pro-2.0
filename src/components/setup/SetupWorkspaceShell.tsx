"use client";

import { useRouter } from "next/navigation";
import type { ReactNode, RefObject, SelectHTMLAttributes } from "react";
import { ArrowLeft, Camera, Check, ChevronDown, Loader2 } from "lucide-react";
import { goBackSmart } from "@/lib/navigation-history";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type SetupChecklistItem = {
  label: string;
  done: boolean;
};

export function SetupWorkspaceShell({
  contextLabel,
  title,
  subtitle,
  backHref,
  preferBackHref = false,
  skippingSetup,
  onSkipSetup,
  showSetupReminder,
  avatarUrl,
  avatarInitials,
  avatarUploading,
  avatarInputRef,
  onAvatarSelect,
  sidebar,
  children,
}: {
  contextLabel: string;
  title: string;
  subtitle: string;
  backHref: string;
  preferBackHref?: boolean;
  skippingSetup: boolean;
  onSkipSetup: () => void;
  showSetupReminder: boolean;
  avatarUrl: string | null;
  avatarInitials: string;
  avatarUploading: boolean;
  avatarInputRef: RefObject<HTMLInputElement | null>;
  onAvatarSelect: (file: File) => void;
  sidebar: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <div className="min-h-screen bg-[#f6f8fb] text-foreground dark:bg-background">
      {showSetupReminder ? (
        <div
          role="status"
          className="fixed right-5 top-5 z-50 w-[min(360px,calc(100vw-2.5rem))] rounded-xl border border-amber-300/80 bg-amber-50 p-4 text-sm text-amber-950 shadow-card dark:border-amber-800/60 dark:bg-amber-950/90 dark:text-amber-100"
        >
          <p className="font-medium">Profile setup remaining</p>
          <p className="mt-1 text-amber-800 dark:text-amber-200">
            Add your core details to finish setting up your account
          </p>
        </div>
      ) : null}

      <header className="sticky top-0 z-30 border-b border-border/70 bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Logo />
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onSkipSetup}
              disabled={skippingSetup}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 sm:text-sm"
            >
              {skippingSetup ? "Skipping..." : "Skip for now"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (preferBackHref) {
                  router.push(backHref);
                  return;
                }
                goBackSmart(router, backHref);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/80 bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:text-sm cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
              Back
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="mb-8 flex flex-col gap-6 border-b border-border/70 pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-md border border-border/80 bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              {contextLabel}
            </div>
            <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base">{subtitle}</p>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-card p-3 shadow-xs">
            <div className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-border/70 bg-muted text-sm font-semibold text-primary">
              {avatarUrl ? (
                <img src={avatarUrl} alt="Profile" className="h-full w-full object-cover" />
              ) : (
                avatarInitials
              )}
            </div>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onAvatarSelect(file);
              }}
            />
            <div className="min-w-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={avatarUploading}
                onClick={() => avatarInputRef.current?.click()}
                className="h-9 gap-1.5 rounded-lg text-xs font-medium"
              >
                {avatarUploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                ) : (
                  <Camera className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
                )}
                {avatarUploading ? "Uploading..." : avatarUrl ? "Change photo" : "Add photo"}
              </Button>
              <p className="mt-1 text-xs text-muted-foreground">JPG, PNG or WebP</p>
            </div>
          </div>
        </div>

        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div>{children}</div>
          <aside className="space-y-4 lg:sticky lg:top-24">{sidebar}</aside>
        </div>
      </main>
    </div>
  );
}

export function SetupChapter({
  step,
  title,
  description,
  completed,
  children,
}: {
  step: string;
  title: string;
  description?: string;
  completed?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-border/70 p-6 first:border-t-0 sm:p-8">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "mt-0.5 inline-flex h-6 min-w-7 items-center justify-center rounded-md border px-1.5 font-mono text-xs font-medium tabular-nums",
              completed
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-border bg-muted/60 text-muted-foreground",
            )}
          >
            {step}
          </span>
          <div>
            <h2 className="font-display text-base font-semibold text-foreground sm:text-lg">
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>
        {completed ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <Check className="h-3.5 w-3.5" strokeWidth={2} />
            Ready
          </span>
        ) : null}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function SetupSelect({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select
        {...props}
        className={cn(
          "h-10 w-full appearance-none rounded-lg border border-input bg-background px-3 pr-9 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        strokeWidth={1.75}
      />
    </div>
  );
}

export function SetupReadinessCard({
  items,
  footerNote,
}: {
  items: SetupChecklistItem[];
  footerNote: string;
}) {
  const completedCount = items.filter((item) => item.done).length;
  const percent = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  return (
    <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-foreground">Setup progress</p>
        <span className="font-mono text-xs font-medium tabular-nums text-muted-foreground">
          {completedCount}/{items.length}
        </span>
      </div>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
      <ul className="mt-4 space-y-2.5">
        {items.map((item) => (
          <li key={item.label} className="flex items-center gap-2.5 text-sm">
            <span
              className={cn(
                "grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors",
                item.done
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "border-border bg-muted/40 text-transparent",
              )}
            >
              <Check className="h-3 w-3" strokeWidth={2.25} />
            </span>
            <span className={item.done ? "text-foreground" : "text-muted-foreground"}>
              {item.label}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-border/60 pt-3 text-xs leading-5 text-muted-foreground">
        {footerNote}
      </p>
    </div>
  );
}
