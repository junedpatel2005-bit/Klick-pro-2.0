import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";

export type RouteEntityType = "user" | "pro" | "client" | "job" | "project" | "file";

const LEGACY_PREFIX = "enc_";
const TOKEN_VERSION = 0x02;
const ENTITY_CODES: Record<RouteEntityType, number> = {
  user: 1,
  pro: 2,
  client: 3,
  job: 4,
  project: 5,
  file: 6,
};
const CODE_TO_ENTITY: Record<number, RouteEntityType> = {
  1: "user",
  2: "pro",
  3: "client",
  4: "job",
  5: "project",
  6: "file",
};

function getRouteSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
    process.env.OAUTH_STATE_SECRET?.trim() ||
    "klick-pro-dev-route-cipher-key"
  );
}

function getCipherKey(): Buffer {
  return createHash("sha256").update(`kp-route-key:${getRouteSecret()}`).digest();
}

function getSivEncKey(): Buffer {
  return createHash("sha256").update(`kp-siv-enc:${getRouteSecret()}`).digest();
}

function getSivMacKey(): Buffer {
  return createHash("sha256").update(`kp-siv-mac:${getRouteSecret()}`).digest();
}

/**
 * Encrypts an internal integer primary key into a deterministic, URL-safe,
 * authenticated 27-character opaque token bound to its entity type so raw
 * database/user IDs and encryption prefixes are never exposed in browser URLs.
 */
export function encryptRouteToken(type: RouteEntityType, id: number): string {
  if (!Number.isSafeInteger(id) || id <= 0 || id > 0xffff_ffff_ffff) {
    throw new Error(`Invalid ${type} id for route encryption.`);
  }
  const plaintext = Buffer.alloc(8);
  plaintext[0] = TOKEN_VERSION;
  plaintext[1] = ENTITY_CODES[type];
  plaintext.writeUIntBE(id, 2, 6);

  const mac12 = createHmac("sha256", getSivMacKey()).update(plaintext).digest().subarray(0, 12);
  const iv16 = Buffer.concat([mac12, Buffer.alloc(4)]);
  const cipher = createCipheriv("aes-256-ctr", getSivEncKey(), iv16);
  const ciphertext8 = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  return Buffer.concat([mac12, ciphertext8]).toString("base64url");
}

function decryptLegacyToken(
  trimmed: string,
  expectedType?: RouteEntityType,
): number | null {
  try {
    const buf = Buffer.from(trimmed.slice(LEGACY_PREFIX.length), "base64url");
    if (buf.length < 12 + 16 + 3) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", getCipherKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const match = decrypted.match(/^kp1:(user|pro|client|job|project|file):(\d+)$/);
    if (!match) return null;
    const [, tokenType, idStr] = match;
    if (expectedType && tokenType !== expectedType) {
      return null;
    }
    const parsedId = Number(idStr);
    return Number.isSafeInteger(parsedId) && parsedId > 0 ? parsedId : null;
  } catch {
    return null;
  }
}

/**
 * Verifies and decrypts an opaque route token (or legacy `enc_...` token)
 * for the expected entity type. Returns null if invalid, tampered, or mismatched.
 */
export function decryptRouteToken(
  raw: string | null | undefined,
  expectedType?: RouteEntityType,
): number | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith(LEGACY_PREFIX)) {
    return decryptLegacyToken(trimmed, expectedType);
  }
  if (!/^[A-Za-z0-9_-]{27}$/.test(trimmed)) return null;

  try {
    const buf = Buffer.from(trimmed, "base64url");
    if (buf.length !== 20) return null;
    const mac12 = buf.subarray(0, 12);
    const ciphertext8 = buf.subarray(12);
    const iv16 = Buffer.concat([mac12, Buffer.alloc(4)]);
    const decipher = createDecipheriv("aes-256-ctr", getSivEncKey(), iv16);
    const plaintext = Buffer.concat([decipher.update(ciphertext8), decipher.final()]);
    const expectedMac12 = createHmac("sha256", getSivMacKey())
      .update(plaintext)
      .digest()
      .subarray(0, 12);
    if (!timingSafeEqual(mac12, expectedMac12)) return null;
    if (plaintext[0] !== TOKEN_VERSION) return null;

    const tokenType = CODE_TO_ENTITY[plaintext[1] ?? 0];
    if (!tokenType) return null;
    if (expectedType && tokenType !== expectedType) {
      return null;
    }
    const parsedId = plaintext.readUIntBE(2, 6);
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
    case "file":
      return `/api/v1/portal/project-files/${token}${cleanSuffix}`;
  }
}

export function buildProjectFileUrl(fileId: number): string {
  return buildEncryptedAppPath("file", fileId);
}

/**
 * Rewrites legacy raw numeric project-file URLs inside serialized JSON arrays
 * (`/api/v1/portal/project-files/10` or `/api/portal/project-files/10`) to encrypted tokens.
 */
export function rewriteProjectFileJsonUrls(rawJson: string | null | undefined): string | null | undefined {
  if (!rawJson) return rawJson;
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return rawJson;
    let changed = false;
    const rewritten = parsed.map((item) => {
      if (!item || typeof item !== "object") return item;
      const record = item as Record<string, unknown>;
      const id = typeof record.id === "number" && Number.isSafeInteger(record.id) && record.id > 0
        ? record.id
        : null;
      const url = typeof record.url === "string" ? record.url : null;
      const numericMatch = url?.match(/^(\/api(?:\/v1)?\/portal\/project-files)\/(\d+)([?#].*)?$/);
      const targetId = numericMatch ? Number(numericMatch[2]) : id;
      if (targetId && Number.isSafeInteger(targetId) && targetId > 0) {
        const suffix = numericMatch?.[3] ?? "";
        const nextUrl = `${buildProjectFileUrl(targetId)}${suffix}`;
        if (nextUrl !== url) {
          changed = true;
          return { ...record, url: nextUrl };
        }
      }
      return item;
    });
    return changed ? JSON.stringify(rewritten) : rawJson;
  } catch {
    return rawJson;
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
