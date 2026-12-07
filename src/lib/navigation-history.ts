"use client";

const STORAGE_KEY = "klickpro:nav-stack";
const MAX_HISTORY_ENTRIES = 50;

const AUTH_ROUTE_PREFIXES = [
  "/login",
  "/signup",
  "/register",
  "/admin/login",
  "/verify",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
  "/api",
];

let inSessionStack: string[] = [];

export function getCurrentRelativeUrl(): string {
  if (typeof window === "undefined") return "/";
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

export function isAuthOrTransientRoute(url: string): boolean {
  const pathOnly = url.split(/[?#]/)[0] || "/";
  return AUTH_ROUTE_PREFIXES.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`),
  );
}

function readStoredStack(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is string =>
        typeof entry === "string" && entry.startsWith("/") && !isAuthOrTransientRoute(entry),
    );
  } catch {
    return [];
  }
}

function writeStoredStack(stack: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(stack.slice(-MAX_HISTORY_ENTRIES)),
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function pushUnique(stack: string[], url: string): string[] {
  if (!url.startsWith("/") || isAuthOrTransientRoute(url)) return stack;
  if (stack[stack.length - 1] === url) return stack;
  const next = [...stack, url];
  return next.length > MAX_HISTORY_ENTRIES ? next.slice(-MAX_HISTORY_ENTRIES) : next;
}

/**
 * Records a normal client navigation or tab push transition.
 */
export function recordNavigationVisit(url: string) {
  if (typeof window === "undefined" || !url.startsWith("/") || isAuthOrTransientRoute(url)) {
    return;
  }

  inSessionStack = pushUnique(inSessionStack, url);

  const stored = readStoredStack();
  const nextStored = pushUnique(stored, url);
  if (nextStored !== stored) {
    writeStoredStack(nextStored);
  }
}

/**
 * Replaces the top URL in the tracked stack (used when normalizing query params like ?posted=1).
 */
export function replaceNavigationUrl(url: string) {
  if (typeof window === "undefined" || !url.startsWith("/") || isAuthOrTransientRoute(url)) {
    return;
  }

  if (inSessionStack.length > 0) {
    inSessionStack = [...inSessionStack.slice(0, -1), url];
  } else {
    inSessionStack = [url];
  }

  const stored = readStoredStack();
  const nextStored = stored.length > 0 ? [...stored.slice(0, -1), url] : [url];
  writeStoredStack(nextStored);
}

/**
 * Synchronizes tracked stacks when the user clicks Browser Back / Forward (`popstate`).
 */
export function syncNavigationOnPopState(url: string) {
  if (typeof window === "undefined" || !url.startsWith("/") || isAuthOrTransientRoute(url)) {
    return;
  }

  const trimToMatch = (stack: string[]): string[] => {
    const idx = stack.lastIndexOf(url);
    if (idx >= 0) {
      return stack.slice(0, idx + 1);
    }
    return pushUnique(stack, url);
  };

  inSessionStack = trimToMatch(inSessionStack);
  writeStoredStack(trimToMatch(readStoredStack()));
}

/**
 * Navigates cleanly to the exact previous in-app page or tab view when available,
 * never bouncing back to auth pages or leaving the site, with a safe fallback route.
 */
export function goBackSmart(
  router: { back: () => void; push: (href: string) => void },
  fallbackHref: string,
) {
  if (typeof window === "undefined") {
    router.push(fallbackHref);
    return;
  }

  const currentUrl = getCurrentRelativeUrl();

  // If this session tracked multiple live steps (including tab pushState entries)
  // and the top matches our current location, native browser back pops cleanly one step.
  if (
    inSessionStack.length >= 2 &&
    inSessionStack[inSessionStack.length - 1] === currentUrl &&
    window.history.length > 1
  ) {
    router.back();
    return;
  }

  // Fallback for page reloads where sessionStorage kept previous internal routes
  const stored = readStoredStack();
  while (stored.length > 0 && stored[stored.length - 1] === currentUrl) {
    stored.pop();
  }
  const previousStored = stored[stored.length - 1];
  if (previousStored && !isAuthOrTransientRoute(previousStored) && previousStored !== currentUrl) {
    writeStoredStack(stored);
    router.push(previousStored);
    return;
  }

  // Fallback to same-origin non-auth referrer if the page was opened cleanly via browser navigation
  if (window.history.length > 1 && document.referrer) {
    try {
      const ref = new URL(document.referrer);
      const refRelative = `${ref.pathname}${ref.search}${ref.hash}`;
      if (
        ref.origin === window.location.origin &&
        !isAuthOrTransientRoute(refRelative) &&
        refRelative !== currentUrl
      ) {
        router.back();
        return;
      }
    } catch {
      // Ignore malformed referrer
    }
  }

  router.push(fallbackHref);
}
