"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { recordNavigationVisit } from "@/lib/navigation-history";

/**
 * Keeps a tab or section filter synchronized with a URL query parameter (default: `"tab"`).
 * Switching sections pushes onto browser history via `history.pushState` without scrolling
 * or reloading, so both browser Back and in-app Back return to the previous tab/page cleanly.
 */
export function usePersistedTab<T extends string>(
  validTabs: readonly T[],
  defaultTab: T,
  paramName = "tab",
): [T, (nextTab: T) => void] {
  const validTabsRef = useRef(validTabs);
  validTabsRef.current = validTabs;
  const validTabsKey = validTabs.join("\u0000");

  const [tab, setTabState] = useState<T>(defaultTab);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncFromLocation = () => {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get(paramName);
      if (raw && (validTabsRef.current as readonly string[]).includes(raw)) {
        setTabState(raw as T);
      } else {
        setTabState(defaultTab);
      }
    };
    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, [defaultTab, paramName, validTabsKey]);

  const setTab = useCallback(
    (nextTab: T) => {
      setTabState(nextTab);
      if (typeof window === "undefined") return;
      const url = new URL(window.location.href);
      if (nextTab === defaultTab) {
        url.searchParams.delete(paramName);
      } else {
        url.searchParams.set(paramName, nextTab);
      }
      const nextRelative = `${url.pathname}${url.search}${url.hash}`;
      const currentRelative = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (nextRelative !== currentRelative) {
        window.history.pushState(null, "", nextRelative);
        recordNavigationVisit(nextRelative);
      }
    },
    [defaultTab, paramName],
  );

  return [tab, setTab];
}
