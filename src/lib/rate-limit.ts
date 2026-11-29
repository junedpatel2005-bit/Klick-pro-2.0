import "server-only";
import { createHash } from "node:crypto";

type RateLimitEntry = {
  count: number;
  reset: number;
};

const MAX_RATE_LIMIT_ENTRIES = 50_000;

// Use a global singleton across serverless warm invocations
const globalForRateLimit = global as unknown as {
  rateLimitMap?: Map<string, RateLimitEntry>;
  rateLimitLastCleanup?: number;
};

const attempts = globalForRateLimit.rateLimitMap ?? new Map<string, RateLimitEntry>();
globalForRateLimit.rateLimitMap = attempts;

function parseLastForwardedIp(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const parts = headerValue
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1]! : null;
}

/**
 * Resolves the caller IP without blindly trusting client-spoofed leftmost X-Forwarded-For values.
 */
export function getClientIp(request: Request): string {
  const reqWithIp = request as Request & { ip?: string };
  if (reqWithIp.ip) return reqWithIp.ip.trim();

  const trustProxyHeaders =
    process.env.TRUST_PROXY === "1" || process.env.NODE_ENV !== "production";
  if (trustProxyHeaders) {
    const cfIp = request.headers.get("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp;

    const realIp = request.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;

    const forwarded = parseLastForwardedIp(request.headers.get("x-forwarded-for"));
    if (forwarded) return forwarded;
  }

  return process.env.NODE_ENV === "production" ? "untrusted-proxy" : "local";
}

/**
 * Builds an isolated rate-limit key so distinct users never share a single
 * `"direct"` / `"untrusted-proxy"` bucket when reverse proxy headers are unavailable.
 */
export function buildRateLimitKey(
  action: string,
  request: Request,
  identifier?: string | null,
): string {
  const ip = getClientIp(request);
  const trimmedId = identifier?.trim().toLowerCase();
  if (trimmedId) {
    const idHash = createHash("sha256").update(trimmedId).digest("hex").slice(0, 16);
    return `${action}:${ip}:id:${idHash}`;
  }

  if (ip !== "untrusted-proxy" && ip !== "local") {
    return `${action}:${ip}`;
  }

  // Fallback per-caller discriminator for anonymous routes without a trusted IP
  const ua = request.headers.get("user-agent") ?? "";
  const cookie = request.headers.get("cookie") ?? "";
  const forwardedHint = request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip") ?? "";
  const anonHash = createHash("sha256")
    .update(`${ua}|${cookie.slice(0, 128)}|${forwardedHint}`)
    .digest("hex")
    .slice(0, 16);
  return `${action}:${ip}:anon:${anonHash}`;
}

// Periodic garbage collection every 5 minutes to prevent memory leaks
function cleanupExpired(force = false) {
  const now = Date.now();
  if (
    !force &&
    globalForRateLimit.rateLimitLastCleanup &&
    now - globalForRateLimit.rateLimitLastCleanup < 300_000
  ) {
    return;
  }
  globalForRateLimit.rateLimitLastCleanup = now;
  for (const [key, entry] of attempts.entries()) {
    if (entry.reset < now) {
      attempts.delete(key);
    }
  }
  if (attempts.size > MAX_RATE_LIMIT_ENTRIES) {
    const excess = attempts.size - MAX_RATE_LIMIT_ENTRIES;
    let removed = 0;
    for (const key of attempts.keys()) {
      attempts.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export function rateLimit(key: string, limit = 5, windowMs = 60_000): boolean {
  const now = Date.now();
  cleanupExpired(attempts.size >= MAX_RATE_LIMIT_ENTRIES);

  const entry = attempts.get(key);
  if (!entry || entry.reset < now) {
    attempts.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

export function checkRateLimit(
  key: string,
  limit = 5,
  windowMs = 60_000,
): { allowed: boolean; remaining: number; resetMs: number } {
  const now = Date.now();
  cleanupExpired();

  const entry = attempts.get(key);
  if (!entry || entry.reset < now) {
    attempts.set(key, { count: 1, reset: now + windowMs });
    return { allowed: true, remaining: limit - 1, resetMs: windowMs };
  }

  if (entry.count >= limit) {
    return { allowed: false, remaining: 0, resetMs: Math.max(0, entry.reset - now) };
  }

  entry.count += 1;
  return { allowed: true, remaining: limit - entry.count, resetMs: Math.max(0, entry.reset - now) };
}

/** Clear a successful credential attempt so a previous typo cannot lock a user out. */
export function clearRateLimit(key: string): void {
  attempts.delete(key);
}
