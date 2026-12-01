export function sanitizeAuthNextPath(requestedPath: string | null | undefined): string | null {
  if (!requestedPath) return null;
  const trimmed = requestedPath.trim();
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.includes("\\") &&
    !/[\r\n\t\0:]/.test(trimmed) &&
    !trimmed.startsWith("/api/") &&
    !trimmed.startsWith("/_next/")
  ) {
    return trimmed;
  }
  return null;
}

export function buildGoogleOAuthStartUrl(options: {
  intent: "login" | "register";
  role?: "CLIENT" | "PROFESSIONAL";
  nextPath?: string | null;
  termsAccepted?: boolean;
}): string {
  const googleUrl = new URL("/api/auth/google", window.location.origin);
  googleUrl.searchParams.set("intent", options.intent);
  if (options.role) {
    googleUrl.searchParams.set("role", options.role);
  }
  if (options.nextPath) {
    googleUrl.searchParams.set("next", options.nextPath);
  }
  if (options.termsAccepted) {
    googleUrl.searchParams.set("termsAccepted", "1");
  }
  return googleUrl.toString();
}
