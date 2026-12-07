"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  getCurrentRelativeUrl,
  recordNavigationVisit,
  syncNavigationOnPopState,
} from "@/lib/navigation-history";

function NavigationHistoryTrackerInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchString = searchParams.toString();
  const lastPopStateAtRef = useRef<number>(0);

  useEffect(() => {
    const handlePopState = () => {
      lastPopStateAtRef.current = Date.now();
      syncNavigationOnPopState(getCurrentRelativeUrl());
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    const url = getCurrentRelativeUrl();
    // Skip re-pushing immediately after a native popstate already trimmed the stack
    if (Date.now() - lastPopStateAtRef.current < 150) {
      return;
    }
    recordNavigationVisit(url);
  }, [pathname, searchString]);

  return null;
}

export function NavigationHistoryTracker() {
  return (
    <Suspense fallback={null}>
      <NavigationHistoryTrackerInner />
    </Suspense>
  );
}
