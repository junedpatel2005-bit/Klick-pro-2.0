import sanitizeHtml from "sanitize-html";

const ALLOWED_TAGS = [
  "a",
  "blockquote",
  "br",
  "caption",
  "col",
  "colgroup",
  "em",
  "h2",
  "h3",
  "h4",
  "li",
  "ol",
  "p",
  "strong",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "ul",
];

const ALLOWED_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"]);

function isSafeHref(rawHref: string): boolean {
  // Strip ASCII control/whitespace tricks before checking scheme or relative path
  const cleaned = [...rawHref]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code > 0x20 && code !== 0x7f;
    })
    .join("");
  if (!cleaned || cleaned.includes("\\")) {
    return false;
  }

  if (cleaned.startsWith("#")) {
    return true;
  }

  if (cleaned.startsWith("/")) {
    // Disallow protocol-relative (//host) URLs
    return !cleaned.startsWith("//");
  }

  try {
    const parsed = new URL(cleaned);
    return ALLOWED_SCHEMES.has(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

export function sanitizeCmsHtml(value: string): string {
  if (!value) return "";

  return sanitizeHtml(value, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ["href", "target", "rel"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: {
      a: ["http", "https", "mailto", "tel"],
    },
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    nonTextTags: ["script", "style", "textarea", "option", "noscript", "iframe", "object", "embed", "svg", "math"],
    transformTags: {
      a: (tagName, attribs) => {
        const nextAttribs: Record<string, string> = {};

        if (typeof attribs.href === "string" && isSafeHref(attribs.href)) {
          nextAttribs.href = attribs.href.trim();
        }

        if (attribs.target === "_blank") {
          nextAttribs.target = "_blank";
          nextAttribs.rel = "noopener noreferrer";
        } else if (attribs.target === "_self") {
          nextAttribs.target = "_self";
        }

        return {
          tagName,
          attribs: nextAttribs,
        };
      },
    },
  });
}
