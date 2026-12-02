"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Keeps a tab or section filter synchronized with a URL query parameter (default: `"tab"`).
 * Switching sections updates the URL via `history.replaceState` without scrolling or reloading,
 * and browser reloads restore the active section instead of falling back to the default.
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
        window.history.replaceState(null, "", nextRelative);
      }
    },
    [defaultTab, paramName],
  );

  return [tab, setTab];
}
