const GA_MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]+$/i;

const SENSITIVE_QUERY_KEYS = new Set([
  "token",
  "code",
  "otp",
  "email",
  "phone",
  "next",
  "password",
  "state",
  "redirect",
]);

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Returns the validated GA4 Measurement ID when analytics is enabled, or null.
 */
export function getGaMeasurementId(): string | null {
  const enabled = process.env.NEXT_PUBLIC_GA_ENABLED?.trim().toLowerCase();
  if (enabled === "false" || enabled === "0") {
    return null;
  }
  const raw = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
  if (!raw || !GA_MEASUREMENT_ID_PATTERN.test(raw)) {
    return null;
  }
  return raw.toUpperCase();
}

const EXCLUDED_ANALYTICS_PREFIXES = [
  "/admin",
  "/ladmin",
  "/dashboard",
  "/discover",
  "/earnings",
  "/verification",
  "/my-info",
  "/notifications",
  "/messages",
  "/my-jobs",
  "/post-job",
  "/reports",
  "/reviews",
  "/client",
  "/client-profile",
  "/professional",
  "/professional-profile",
  "/professional-home",
  "/project",
  "/verify",
  "/verify-email",
  "/reset-password",
];

/**
 * Excludes internal admin routes, signed-in private portals, per-project token pages,
 * and sensitive auth-token routes from Google Analytics tracking.
 */
export function isAnalyticsRouteExcluded(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return EXCLUDED_ANALYTICS_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Builds a clean relative path that keeps attribution params (utm_*, gclid, ref)
 * while stripping auth tokens and PII query parameters.
 */
export function sanitizeAnalyticsPath(pathname: string, searchString: string): string {
  const basePath = pathname || "/";
  if (!searchString) return basePath;

  const incoming = new URLSearchParams(searchString);
  const kept = new URLSearchParams();
  incoming.forEach((value, key) => {
    if (!SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      kept.append(key, value);
    }
  });

  const query = kept.toString();
  return query ? `${basePath}?${query}` : basePath;
}

function canDispatchAnalytics(): boolean {
  if (typeof window === "undefined") return false;
  if (!getGaMeasurementId()) return false;
  if (isAnalyticsRouteExcluded(window.location.pathname)) return false;
  return typeof window.gtag === "function";
}

export function trackPageView(pagePath: string): void {
  if (!canDispatchAnalytics()) return;
  try {
    const pageLocation = `${window.location.origin}${pagePath}`;
    window.gtag?.("event", "page_view", {
      page_path: pagePath,
      page_location: pageLocation,
      page_title: document.title,
    });
  } catch {
    // Analytics errors must never interrupt navigation
  }
}

export function trackEvent(
  eventName: string,
  params?: Record<string, string | number | boolean | undefined>,
): void {
  if (!canDispatchAnalytics()) return;
  try {
    const cleanParams: Record<string, string | number | boolean> = {};
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined) cleanParams[key] = value;
      }
    }
    window.gtag?.("event", eventName, cleanParams);
  } catch {
    // Analytics errors must never break user flows
  }
}

export function trackSignUp(role: "client" | "pro"): void {
  trackEvent("sign_up", {
    method: "email",
    user_role: role === "pro" ? "professional" : "client",
  });
}

export function trackLogin(method: "email" | "phone_otp"): void {
  trackEvent("login", { method });
}

export function trackJobPosted(category?: string): void {
  trackEvent("job_posted", {
    category: category?.trim() || "general",
  });
}

export function trackWalletTopUp(amountInr: number): void {
  if (!Number.isFinite(amountInr) || amountInr <= 0) return;
  trackEvent("wallet_topup", {
    currency: "INR",
    value: amountInr,
  });
}
