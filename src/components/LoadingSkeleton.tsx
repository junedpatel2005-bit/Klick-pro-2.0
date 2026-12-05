"use client";

import React from "react";
import Skeleton, { SkeletonTheme } from "react-loading-skeleton";

export function AppSkeleton({ children }: { children: React.ReactNode }) {
  return (
    <SkeletonTheme baseColor="var(--color-muted)" highlightColor="var(--color-card)">
      {children}
    </SkeletonTheme>
  );
}

export function BrandedLogoBadge({
  title = "Loading Klick-Pro…",
  subtitle = "Preparing your experience, please wait a moment…",
}: {
  title?: string;
  subtitle?: string;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden p-4">
      <div className="relative flex w-full max-w-[calc(100vw-2rem)] flex-col items-center justify-center overflow-hidden rounded-3xl border border-border/80 bg-background/90 p-5 text-center shadow-2xl shadow-primary/10 backdrop-blur-xl animate-[scale-in_0.25s_ease-out] dark:bg-card/90 sm:max-w-sm sm:p-7">
        {/* Dynamic Multi-Color Ambient Glow */}
        <div className="pointer-events-none absolute -top-8 h-36 w-36 rounded-full bg-gradient-to-tr from-primary/30 via-violet-500/20 to-sky-400/25 blur-2xl animate-pulse" />

        {/* Logo Container with Dual Orbital Rings */}
        <div className="relative mb-4 flex items-center justify-center">
          <div className="absolute -inset-3 rounded-full border-2 border-transparent border-t-primary border-r-violet-500/80 animate-spin [animation-duration:1.8s] drop-shadow-[0_0_10px_rgba(99,102,241,0.5)]" />
          <div className="absolute -inset-1.5 rounded-full border border-dashed border-sky-400/40 border-b-primary/60 animate-[spin_3s_linear_infinite_reverse]" />
          <div className="absolute -inset-1 rounded-2xl bg-primary/10 animate-ping opacity-25" />
          <div className="relative z-10 grid h-14 w-14 place-items-center rounded-2xl border border-white/60 dark:border-white/10 bg-gradient-to-b from-white/95 to-slate-50/90 dark:from-slate-900/90 dark:to-slate-950/95 p-2.5 shadow-md shadow-primary/10">
            <img
              src="/logo-icon.png"
              alt="Klick-Pro"
              className="h-full w-full object-contain filter drop-shadow-sm animate-[pulse_2.2s_cubic-bezier(0.4,0,0.6,1)_infinite]"
            />
          </div>
        </div>

        {/* Brand Badge */}
        <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-0.5 mb-1.5 backdrop-blur-md">
          <span className="font-display text-xs font-extrabold tracking-tight bg-gradient-to-r from-primary via-violet-600 to-indigo-600 dark:from-primary dark:via-violet-400 dark:to-indigo-300 bg-clip-text text-transparent">
            Klick-Pro
          </span>
          <span className="relative flex h-1.5 w-1.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
          </span>
        </div>

        {/* Dynamic Action Title with Animated Wave Dots */}
        <h3 className="font-display text-sm font-bold text-foreground tracking-tight flex items-center justify-center gap-1">
          <span>{title}</span>
          <span className="inline-flex tracking-widest text-primary font-black">
            <span className="animate-[login-dot_1.2s_infinite_100ms]">.</span>
            <span className="animate-[login-dot_1.2s_infinite_250ms]">.</span>
            <span className="animate-[login-dot_1.2s_infinite_400ms]">.</span>
          </span>
        </h3>

        {/* Subtitle */}
        {subtitle && (
          <p className="mt-1 text-xs text-muted-foreground max-w-[240px] leading-relaxed line-clamp-2">
            {subtitle}
          </p>
        )}

        {/* Sleek Gradient Shimmer Progress Bar */}
        <div className="relative mt-3.5 h-1.5 w-36 overflow-hidden rounded-full bg-muted border border-border/60 shadow-inner">
          <div className="h-full w-full bg-gradient-to-r from-primary via-violet-500 to-sky-400 rounded-full animate-login-button-shimmer" />
        </div>
      </div>
    </div>
  );
}

export function CardListSkeleton({
  count = 3,
  title = "Loading content…",
  subtitle = "Fetching updates and details…",
  showLogo = true,
}: {
  count?: number;
  title?: string;
  subtitle?: string;
  showLogo?: boolean;
} = {}) {
  return (
    <AppSkeleton>
      <div className="relative min-h-[360px]" aria-label="Loading content" role="status">
        {showLogo && <BrandedLogoBadge title={title} subtitle={subtitle} />}
        <div className={`space-y-3 ${showLogo ? "opacity-35" : ""}`}>
          {Array.from({ length: count }, (_, index) => (
            <div key={index} className="rounded-2xl border border-border bg-card p-5 sm:p-6">
              <div className="flex gap-4">
                <Skeleton circle width={44} height={44} />
                <div className="min-w-0 flex-1">
                  <Skeleton width="42%" height={20} />
                  <div className="mt-3 flex gap-3">
                    <Skeleton width={115} />
                    <Skeleton width={145} />
                  </div>
                </div>
                <Skeleton className="hidden sm:block" width={105} height={36} borderRadius={9} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppSkeleton>
  );
}

export function DashboardSkeleton({
  title = "Loading Dashboard…",
  subtitle = "Fetching real-time platform metrics…",
  showLogo = true,
}: {
  title?: string;
  subtitle?: string;
  showLogo?: boolean;
} = {}) {
  return (
    <AppSkeleton>
      <div className="relative min-h-[480px]" aria-label="Loading dashboard" role="status">
        {showLogo && <BrandedLogoBadge title={title} subtitle={subtitle} />}
        <div className={`space-y-6 ${showLogo ? "opacity-35" : ""}`}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} height={142} borderRadius={16} />
            ))}
          </div>
          <Skeleton height={360} borderRadius={16} />
        </div>
      </div>
    </AppSkeleton>
  );
}

export function PageSkeleton({
  title = "Loading Klick-Pro…",
  subtitle = "Preparing your workspace…",
  showLogo = true,
}: {
  title?: string;
  subtitle?: string;
  showLogo?: boolean;
} = {}) {
  return (
    <AppSkeleton>
      <main
        className="relative mx-auto w-full max-w-7xl min-h-[480px] px-4 py-10 sm:px-6 lg:px-8"
        aria-label="Loading page"
        role="status"
      >
        {showLogo && <BrandedLogoBadge title={title} subtitle={subtitle} />}
        <div className={`space-y-8 ${showLogo ? "opacity-35" : ""}`}>
          <div className="space-y-3">
            <Skeleton width={112} height={16} />
            <Skeleton width="min(540px, 90%)" height={42} />
            <Skeleton width="min(680px, 100%)" height={20} />
          </div>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} height={210} borderRadius={16} />
            ))}
          </div>
        </div>
      </main>
    </AppSkeleton>
  );
}

export function AdminPageSkeleton({
  title = "Loading Admin Console…",
  subtitle = "Fetching enterprise metrics and records…",
  showLogo = true,
}: {
  title?: string;
  subtitle?: string;
  showLogo?: boolean;
} = {}) {
  return (
    <AppSkeleton>
      <main
        className="relative space-y-6 p-5 sm:p-8 min-h-[500px]"
        aria-label="Loading administration page"
        role="status"
      >
        {showLogo && <BrandedLogoBadge title={title} subtitle={subtitle} />}
        <div className={`space-y-6 ${showLogo ? "opacity-35" : ""}`}>
          <div className="space-y-3">
            <Skeleton width={140} height={16} />
            <Skeleton width="min(320px, 90%)" height={38} />
            <Skeleton width="min(460px, 100%)" height={18} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} height={126} borderRadius={16} />
            ))}
          </div>
          <Skeleton height={360} borderRadius={16} />
        </div>
      </main>
    </AppSkeleton>
  );
}

export function TableSkeleton({
  rows = 6,
  title = "Loading records…",
  subtitle = "Syncing table data…",
  showLogo = true,
}: {
  rows?: number;
  title?: string;
  subtitle?: string;
  showLogo?: boolean;
} = {}) {
  return (
    <AppSkeleton>
      <div
        className="relative min-h-[420px] rounded-2xl border border-border bg-card p-4 sm:p-6"
        aria-label="Loading table"
        role="status"
      >
        {showLogo && <BrandedLogoBadge title={title} subtitle={subtitle} />}
        <div className={`space-y-4 ${showLogo ? "opacity-35" : ""}`}>
          <div className="flex justify-between items-center pb-3 border-b border-border">
            <Skeleton width={180} height={24} />
            <Skeleton width={120} height={32} borderRadius={8} />
          </div>
          <div className="space-y-3">
            {Array.from({ length: rows }, (_, index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-4 py-2 border-b border-border/50"
              >
                <Skeleton width="25%" height={18} />
                <Skeleton width="20%" height={18} />
                <Skeleton width="15%" height={18} />
                <Skeleton width="15%" height={18} />
                <Skeleton width="10%" height={28} borderRadius={6} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppSkeleton>
  );
}

export function MessagesSkeleton({
  title = "Loading conversations…",
  subtitle = "Connecting to real-time messaging…",
  showLogo = true,
}: {
  title?: string;
  subtitle?: string;
  showLogo?: boolean;
} = {}) {
  return (
    <AppSkeleton>
      <div
        className="relative flex h-[calc(100vh-8rem)] min-h-[450px] rounded-2xl border border-border bg-card overflow-hidden"
        aria-label="Loading messages"
        role="status"
      >
        {showLogo && <BrandedLogoBadge title={title} subtitle={subtitle} />}
        <div className={`flex w-full ${showLogo ? "opacity-35" : ""}`}>
          <div className="w-80 border-r border-border p-4 space-y-3 hidden md:block">
            <Skeleton height={36} borderRadius={10} />
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="flex gap-3 items-center p-2">
                <Skeleton circle width={40} height={40} />
                <div className="flex-1 space-y-1.5">
                  <Skeleton width="60%" height={16} />
                  <Skeleton width="85%" height={12} />
                </div>
              </div>
            ))}
          </div>
          <div className="flex-1 p-6 flex flex-col justify-between">
            <div className="flex items-center gap-3 pb-4 border-b border-border">
              <Skeleton circle width={42} height={42} />
              <div className="space-y-1">
                <Skeleton width={160} height={18} />
                <Skeleton width={100} height={12} />
              </div>
            </div>
            <div className="space-y-4 py-8">
              <Skeleton width="40%" height={40} borderRadius={14} />
              <Skeleton width="55%" height={56} borderRadius={14} className="ml-auto" />
              <Skeleton width="35%" height={36} borderRadius={14} />
            </div>
            <Skeleton height={48} borderRadius={14} />
          </div>
        </div>
      </div>
    </AppSkeleton>
  );
}

export function WalletContentSkeleton() {
  return (
    <AppSkeleton>
      <div className="space-y-6" aria-label="Loading wallet content" role="status">
        {/* 4 Summary Metric Card Skeletons */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="rounded-2xl border border-border bg-card p-5 shadow-soft flex flex-col justify-between"
            >
              <div>
                <Skeleton circle width={22} height={22} />
                <div className="mt-4">
                  <Skeleton width={110} height={34} borderRadius={8} />
                </div>
                <div className="mt-1.5">
                  <Skeleton width={130} height={14} borderRadius={6} />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Top-up / Action Card Skeleton */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="space-y-2.5 flex-1">
              <Skeleton width={135} height={24} borderRadius={999} />
              <Skeleton width={210} height={22} borderRadius={8} />
              <Skeleton width="min(380px, 90%)" height={14} borderRadius={6} />
            </div>
            <div className="w-full max-w-md space-y-3">
              <div className="flex flex-wrap gap-2">
                {[64, 72, 72, 72, 78].map((w, idx) => (
                  <Skeleton key={idx} width={w} height={30} borderRadius={999} />
                ))}
              </div>
              <div className="flex gap-2">
                <Skeleton containerClassName="flex-1" height={48} borderRadius={12} />
                <Skeleton width={128} height={48} borderRadius={12} />
              </div>
            </div>
          </div>
        </div>

        {/* Saved Bank & UPI Accounts Skeleton */}
        <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-soft space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1.5">
              <Skeleton width={210} height={20} borderRadius={6} />
              <Skeleton width={290} height={13} borderRadius={6} />
            </div>
            <Skeleton width={116} height={32} borderRadius={8} />
          </div>
          <div className="space-y-2.5 pt-1">
            {[1, 2].map((i) => (
              <Skeleton key={i} height={64} borderRadius={12} />
            ))}
          </div>
        </div>

        {/* Two-column History & Withdraw Skeleton */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-soft space-y-3">
            <Skeleton width={180} height={22} borderRadius={6} />
            <Skeleton width={220} height={13} borderRadius={6} />
            <div className="space-y-3 pt-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} height={82} borderRadius={14} />
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-soft space-y-4">
            <Skeleton width={130} height={26} borderRadius={999} />
            <Skeleton width={190} height={22} borderRadius={8} />
            <Skeleton height={68} borderRadius={12} />
            <div className="grid grid-cols-2 gap-2">
              <Skeleton height={42} borderRadius={12} />
              <Skeleton height={42} borderRadius={12} />
            </div>
            <Skeleton height={116} borderRadius={16} />
            <Skeleton height={44} borderRadius={12} />
          </div>
        </div>
      </div>
    </AppSkeleton>
  );
}

export function WalletPageSkeleton() {
  return (
    <AppSkeleton>
      <div className="space-y-6" aria-label="Loading wallet" role="status">
        <div className="rounded-3xl border border-border bg-card p-7 shadow-card">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div className="space-y-3 flex-1">
              <Skeleton width={130} height={16} borderRadius={6} />
              <Skeleton width="min(420px, 90%)" height={38} borderRadius={8} />
              <Skeleton width="min(460px, 95%)" height={16} borderRadius={6} />
            </div>
            <Skeleton width={260} height={128} borderRadius={16} />
          </div>
        </div>
        <WalletContentSkeleton />
      </div>
    </AppSkeleton>
  );
}
