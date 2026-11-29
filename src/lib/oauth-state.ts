import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export type GoogleOAuthCookiePayload = {
  state: string;
  intent: "login" | "register";
  role: "CLIENT" | "PROFESSIONAL";
  nextPath: string | null;
  callbackUrl: string;
  termsAccepted: boolean;
};

function getOAuthSigningSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("AUTH_SECRET is required to sign OAuth state.");
  }
  return secret;
}

function signDigest(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret).update(`google-oauth:${encodedPayload}`).digest("base64url");
}

/**
 * Serializes and HMAC-signs the transient Google OAuth state cookie so role,
 * intent, and CSRF state cannot be forged or elevated on the client side.
 */
export function signGoogleOAuthCookie(payload: GoogleOAuthCookiePayload): string {
  const safeRole: "CLIENT" | "PROFESSIONAL" =
    payload.role === "PROFESSIONAL" ? "PROFESSIONAL" : "CLIENT";
  const normalized: GoogleOAuthCookiePayload = {
    ...payload,
    intent: payload.intent === "register" ? "register" : "login",
    role: safeRole,
  };
  const encoded = Buffer.from(JSON.stringify(normalized), "utf8").toString("base64url");
  const sig = signDigest(encoded, getOAuthSigningSecret());
  return `${encoded}.${sig}`;
}

/**
 * Verifies the HMAC-signed Google OAuth state cookie and enforces strict role
 * allowlisting ("CLIENT" | "PROFESSIONAL"). Returns null on tampering or expiry.
 */
export function verifyGoogleOAuthCookie(rawValue: string | undefined): GoogleOAuthCookiePayload | null {
  if (!rawValue || typeof rawValue !== "string") return null;
  const dotIdx = rawValue.indexOf(".");
  if (dotIdx <= 0 || dotIdx === rawValue.length - 1) return null;

  const encoded = rawValue.slice(0, dotIdx);
  const providedSig = rawValue.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;

  try {
    const expectedSig = signDigest(encoded, getOAuthSigningSecret());
    const a = Buffer.from(expectedSig, "utf8");
    const b = Buffer.from(providedSig, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<
      GoogleOAuthCookiePayload
    >;
    if (!parsed || typeof parsed !== "object" || typeof parsed.state !== "string" || !parsed.state) {
      return null;
    }
    if (parsed.role !== "CLIENT" && parsed.role !== "PROFESSIONAL") {
      return null;
    }
    if (parsed.intent !== "login" && parsed.intent !== "register") {
      return null;
    }
    return {
      state: parsed.state,
      intent: parsed.intent,
      role: parsed.role,
      nextPath: typeof parsed.nextPath === "string" ? parsed.nextPath : null,
      callbackUrl: typeof parsed.callbackUrl === "string" ? parsed.callbackUrl : "",
      termsAccepted: parsed.termsAccepted === true,
    };
  } catch {
    return null;
  }
}
