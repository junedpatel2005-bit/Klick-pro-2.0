import sanitizeHtml from "sanitize-html";

/**
 * Allows Unicode letters, combining marks, spaces, hyphens, apostrophes, and periods.
 * Rejects HTML/script tags, brackets, and control characters.
 */
export const PERSON_NAME_REGEX = /^[\p{L}\p{M} .'-]+$/u;

export function stripControlChars(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) out += raw[i];
  }
  return out;
}

export function sanitizePersonName(raw: string): string {
  return stripControlChars(stripHtmlTags(raw))
    .replace(/[<>]/g, "")
    .replace(/[^\p{L}\p{M} .'-]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strips all HTML tags and attributes so plain-text fields (reviews, dispute messages)
 * never persist markup like `<b>bold</b>` or `<script>`.
 */
export function stripHtmlTags(raw: string): string {
  return sanitizeHtml(raw, {
    allowedTags: [],
    allowedAttributes: {},
    disallowedTagsMode: "discard",
  })
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .trim();
}

/**
 * Validates URLs used inside email template buttons / plain-text bodies.
 * Permits http(s) URLs, single-slash site-relative paths, or a pure placeholder token like {{action_url}}.
 */
export function isSafeEmailActionUrl(value: string): boolean {
  const trimmed = stripControlChars(value).trim();
  if (!trimmed) return true;
  if (/^\{\{\s*[a-zA-Z0-9_]+\s*\}\}$/.test(trimmed)) return true;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.includes("\\")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function extractTemplatePlaceholders(value: string): string[] {
  const matches = value.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
  return [...new Set([...matches].map((m) => m[1]!).filter(Boolean))];
}

const APP_PROJECT_FILE_PATH_RE = /^\/api(?:\/v1)?\/portal\/project-files\/[A-Za-z0-9_-]+$/;

/**
 * Restricts dispute evidence URLs strictly to app-issued project-file routes
 * (relative path or same-origin URL resolving to that path).
 */
export function isSafeEvidenceUrl(value: string, allowedOrigin?: string | null): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (APP_PROJECT_FILE_PATH_RE.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (!APP_PROJECT_FILE_PATH_RE.test(parsed.pathname)) return false;
    if (parsed.search || parsed.hash) return false;
    if (allowedOrigin) {
      const originUrl = new URL(allowedOrigin);
      if (parsed.origin !== originUrl.origin) return false;
    } else {
      const configuredSite = process.env.NEXT_PUBLIC_SITE_URL?.trim();
      if (configuredSite) {
        const siteUrl = new URL(configuredSite);
        if (parsed.origin !== siteUrl.origin) return false;
      } else {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}
