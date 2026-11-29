import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac } from "node:crypto";

export type RouteEntityType = "user" | "pro" | "client" | "job" | "project";

const TOKEN_PREFIX = "enc_";

function getCipherKey(): Buffer {
  const secret =
    process.env.AUTH_SECRET?.trim() ||
    process.env.OAUTH_STATE_SECRET?.trim() ||
    "klick-pro-dev-route-cipher-key";
  return createHash("sha256").update(`kp-route-key:${secret}`).digest();
}

/**
 * Encrypts an internal integer primary key into a deterministic, URL-safe,
 * authenticated AES-256-GCM token (`enc_...`) bound to its entity type so raw
 * database/user IDs are never exposed in browser URLs or emails.
 */
export function encryptRouteToken(type: RouteEntityType, id: number): string {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`Invalid ${type} id for route encryption.`);
  }
  const key = getCipherKey();
  const iv = createHmac("sha256", key).update(`kp-iv:${type}:${id}`).digest().subarray(0, 12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const payload = Buffer.from(`kp1:${type}:${id}`, "utf8");
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${TOKEN_PREFIX}${Buffer.concat([iv, tag, encrypted]).toString("base64url")}`;
}

/**
 * Verifies and decrypts an `enc_...` route token for the expected entity type.
 * Returns null if invalid, tampered, or belonging to a different entity type.
 */
export function decryptRouteToken(
  raw: string | null | undefined,
  expectedType?: RouteEntityType,
): number | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith(TOKEN_PREFIX)) return null;

  try {
    const buf = Buffer.from(trimmed.slice(TOKEN_PREFIX.length), "base64url");
    if (buf.length < 12 + 16 + 3) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", getCipherKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const match = decrypted.match(/^kp1:(user|pro|client|job|project):(\d+)$/);
    if (!match) return null;
    const [, tokenType, idStr] = match;
    if (expectedType && tokenType !== expectedType) {
      // Allow "user" tokens only when explicitly expected as "user", strict otherwise
      return null;
    }
    const parsedId = Number(idStr);
    return Number.isSafeInteger(parsedId) && parsedId > 0 ? parsedId : null;
  } catch {
    return null;
  }
}

/**
 * Resolves either an encrypted `enc_...` token or (optionally) a plain positive integer.
 */
export function resolveRouteEntityId(
  raw: string | null | undefined,
  expectedType: RouteEntityType,
  options: { allowNumeric?: boolean } = {},
): number | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const decrypted = decryptRouteToken(trimmed, expectedType);
  if (decrypted !== null) return decrypted;

  if (options.allowNumeric) {
    const parsed = Number(trimmed);
    if (Number.isSafeInteger(parsed) && parsed > 0 && /^\d+$/.test(trimmed)) {
      return parsed;
    }
  }
  return null;
}

/**
 * Builds a clean encrypted application path with no visible numeric IDs.
 */
export function buildEncryptedAppPath(
  type: RouteEntityType,
  id: number,
  suffix = "",
): string {
  const token = encryptRouteToken(type, id);
  const cleanSuffix = suffix ? (suffix.startsWith("/") || suffix.startsWith("?") ? suffix : `/${suffix}`) : "";
  switch (type) {
    case "pro":
      return `/pro/${token}${cleanSuffix}`;
    case "client":
      return `/client/${token}${cleanSuffix}`;
    case "job":
      return `/job/${token}${cleanSuffix}`;
    case "project":
      return `/project/${token}${cleanSuffix}`;
    case "user":
      return `/admin/users/${token}${cleanSuffix}`;
  }
}

/**
 * Rewrites any relative or absolute internal path containing raw numeric IDs
 * (`/pro/12`, `/client/12`, `/job/12`, `/professional/job/12`, `/project/12/tracking`, `/admin/users/12`)
 * into encrypted `enc_...` tokens while preserving query strings and hashes.
 */
export function encryptPathIds(rawHref: string): string {
  if (!rawHref) return rawHref;
  return rawHref.replace(
    /(^|https?:\/\/[^/?#]+)(\/(?:pro|client|job|professional\/jobs?|professional\/my-jobs|project|admin\/users))\/(\d+)(?=[/?#]|$)/g,
    (full, originPart: string, routePrefix: string, idStr: string) => {
      const id = Number(idStr);
      if (!Number.isSafeInteger(id) || id <= 0) return full;
      let entityType: RouteEntityType = "job";
      if (routePrefix === "/pro") entityType = "pro";
      else if (routePrefix === "/client") entityType = "client";
      else if (routePrefix === "/project") entityType = "project";
      else if (routePrefix === "/admin/users") entityType = "user";
      const token = encryptRouteToken(entityType, id);
      return `${originPart}${routePrefix}/${token}`;
    },
  );
}
