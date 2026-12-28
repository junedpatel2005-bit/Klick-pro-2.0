import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";
import { db } from "@/lib/db";
import {
  createSession,
  revokeSession,
  sessionCookie,
  sessionOptions,
  verifySession,
} from "@/lib/auth";
import {
  createPhoneVerificationProof,
  hasValidPhoneVerificationProof,
  phoneProofCookie,
  phoneProofCookieOptions,
} from "@/lib/dev-phone-otp";
import { requestPhoneOtp, verifyPhoneOtp } from "@/lib/phone-otp-provider";
import { phoneLookupCandidates } from "@/lib/sms/sender";
import { clearRateLimit, getClientIp, buildRateLimitKey, rateLimit } from "@/lib/rate-limit";
import {
  ACCOUNT_LOCKED_MESSAGE,
  clearFailedLoginAttempts,
  isAccountLocked,
  recordFailedLoginAttempt,
} from "@/lib/login-lockout";
import { signGoogleOAuthCookie, verifyGoogleOAuthCookie } from "@/lib/oauth-state";
import { sendAuthEmail } from "@/lib/email";
import { enqueueBackgroundJob } from "@/lib/background-jobs";
import { logServerError } from "@/lib/server-logger";
import { notifyAdminsOfNewAccount, notifyUsers } from "@/lib/marketplace-notifications";
import { isValidInternationalPhoneNumber } from "@/lib/phone-validation";
import { hasValidEmailDomain } from "@/lib/email-domain-check";
import { isValidEmailFormat } from "@/lib/email-validation";
import { getSafeRedirectUrl, isAllowedRedirect } from "@/lib/safe-redirect";
import { capitalizeWords } from "@/lib/utils";
import { PASSWORD_POLICY_SUMMARY, SPECIAL_CHAR_REGEX } from "@/lib/password-validation";
import { PERSON_NAME_REGEX, sanitizePersonName } from "@/lib/validation-utils";

const passwordSchema = z
  .string({ error: "Password is required." })
  .min(8, "Password must be at least 8 characters.")
  .regex(/[A-Z]/, "Password must include an uppercase letter.")
  .regex(/[a-z]/, "Password must include a lowercase letter.")
  .regex(/\d/, "Password must include a number.")
  .regex(SPECIAL_CHAR_REGEX, "Password must include a special character.");
const registerSchema = z.object({
  firstName: z
    .string({ error: "First name is required." })
    .trim()
    .min(1, "First name is required.")
    .max(80, "First name cannot exceed 80 characters.")
    .regex(
      PERSON_NAME_REGEX,
      "First name may only contain letters, spaces, hyphens, apostrophes, and periods.",
    ),
  lastName: z
    .string({ error: "Last name is required." })
    .trim()
    .min(1, "Last name is required.")
    .max(80, "Last name cannot exceed 80 characters.")
    .regex(
      PERSON_NAME_REGEX,
      "Last name may only contain letters, spaces, hyphens, apostrophes, and periods.",
    ),
  email: z
    .string({ error: "Email address is required." })
    .trim()
    .email("Please enter a valid email address."),
  phone: z
    .string({ error: "Enter a valid phone number." })
    .min(7, "Phone number must be at least 7 digits.")
    .max(25, "Phone number is too long.")
    .optional(),
  password: passwordSchema,
  role: z.enum(["CLIENT", "PROFESSIONAL"], {
    error: "Please choose either Client or Professional.",
  }),
  terms: z.literal(true, {
    error: "Please accept the terms and privacy policy to continue.",
  }),
});
const credentials = z.object({ email: z.string().email(), password: z.string().min(1) });
const tokenHash = (value: string) => createHash("sha256").update(value).digest("hex");
const clientKey = (request: NextRequest) => getClientIp(request);
const safe = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const DISABLED_ACCOUNT_MESSAGE =
  "This account is disabled. Please contact admin or support team.";
function parseOriginCandidate(raw: string | undefined | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).origin;
  } catch {
    return null;
  }
}

function isLocalhostOrigin(origin: string): boolean {
  try {
    const { hostname } = new URL(origin);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "0.0.0.0";
  } catch {
    return true;
  }
}

function publicAppOrigin(request: NextRequest) {
  const isProd = process.env.NODE_ENV === "production";
  const configuredOrigin =
    parseOriginCandidate(process.env.APP_URL) ??
    parseOriginCandidate(process.env.NEXT_PUBLIC_APP_URL);

  if (configuredOrigin && (!isProd || !isLocalhostOrigin(configuredOrigin))) {
    return configuredOrigin;
  }

  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (forwardedHost && !forwardedHost.includes(":5000") && !forwardedHost.startsWith("0.0.0.0")) {
    const proto = forwardedProto || (isProd ? "https" : "http");
    const candidate = parseOriginCandidate(`${proto}://${forwardedHost}`);
    if (candidate && (!isProd || !isLocalhostOrigin(candidate))) {
      return candidate;
    }
  }

  const requestHost = request.headers.get("host")?.trim();
  if (requestHost && !requestHost.startsWith("0.0.0.0") && !requestHost.includes(":5000")) {
    const proto = forwardedProto || (isProd ? "https" : request.nextUrl.protocol.replace(":", "") || "http");
    const candidate = parseOriginCandidate(`${proto}://${requestHost}`);
    if (candidate && (!isProd || !isLocalhostOrigin(candidate))) {
      return candidate;
    }
  }

  if (configuredOrigin) {
    return configuredOrigin;
  }

  return "http://localhost:3000";
}

async function sendWelcomeToUserIfNeeded(user: {
  id: number;
  role: string;
  firstName?: string | null;
}) {
  if (user.role === "ADMIN") return;
  const welcomeType = user.role === "PROFESSIONAL" ? "WELCOME_PROFESSIONAL" : "WELCOME_CLIENT";
  const alreadySent = await db.userNotification
    .findFirst({
      where: { userId: user.id, type: { in: ["WELCOME_CLIENT", "WELCOME_PROFESSIONAL"] } },
      select: { id: true },
    })
    .catch(() => null);
  if (alreadySent) return;

  const welcomeName = user.firstName?.trim() || "there";
  await notifyUsers([user.id], {
    type: welcomeType,
    title: "Welcome to Klick-Pro!",
    description:
      user.role === "PROFESSIONAL"
        ? "Welcome to the Klick-Pro professional network. Complete your profile and verification to start connecting with clients."
        : "Your Klick-Pro client account is ready. Post jobs and hire trusted professionals with escrow protection.",
    href: user.role === "PROFESSIONAL" ? "/professional/setup" : "/post-job",
    transactional: true,
    templateVariables: {
      user_name: welcomeName,
      client_name: welcomeName,
      prof_name: welcomeName,
      professional_name: welcomeName,
    },
  }).catch(() => {});
}

function getAuthRedirect(
  user: {
    role: string;
    emailVerifiedAt: Date | null;
    lastLoginAt: Date | null;
    professionalCategory?: string | null;
    professionalLatitude?: number | null;
    professionalLongitude?: number | null;
  },
  hasClientProfile: boolean,
  skipSetupCookie: boolean,
): string {
  if (user.role === "ADMIN") return "/admin";
  if (!user.emailVerifiedAt) return "/verify";

  const isInitialSetupWindow = !user.lastLoginAt && !skipSetupCookie;

  if (user.role === "PROFESSIONAL") {
    const hasProProfile =
      Boolean(user.professionalCategory) &&
      user.professionalLatitude !== null &&
      user.professionalLongitude !== null;
    if (!isInitialSetupWindow || hasProProfile) {
      return "/professional-home";
    }
    return "/professional/setup?profileSetup=1";
  }

  // Client role: open setup on registration / first login until profile exists or setup is skipped
  if (!isInitialSetupWindow || hasClientProfile) {
    return "/dashboard";
  }
  return "/client/setup?profileSetup=1";
}

async function createEmailVerificationToken(userId: number) {
  // Revoke all previously issued active tokens for this user
  await db.apiToken.updateMany({
    where: {
      userId,
      kind: "EMAIL_VERIFICATION",
      usedAt: null,
    },
    data: { usedAt: new Date() },
  });

  const raw = randomBytes(32).toString("hex");
  await db.apiToken.create({
    data: {
      userId,
      tokenHash: tokenHash(raw),
      kind: "EMAIL_VERIFICATION",
      expiresAt: new Date(Date.now() + 10 * 60 * 1000), // strictly 10 minutes
    },
  });
  return raw;
}
async function sendEmailVerificationLink(
  email: string,
  raw: string,
  appOrigin: string,
  userName?: string,
) {
  await sendAuthEmail(
    email,
    "Verify your email address for Klick-Pro",
    "Confirm your Klick-Pro email address",
    `${appOrigin}/verify-email?token=${encodeURIComponent(raw)}`,
    "Verify Email Address",
    {
      templateKey: "auth_email_verification",
      userName: userName || "there",
      appOrigin,
      variables: {
        user_name: userName || "there",
        verification_token: raw,
      },
    },
  );
}

type VerifiedUserRedirectSubject = {
  id: number;
  role: string;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  professionalCategory: string | null;
  professionalLatitude: number | null;
  professionalLongitude: number | null;
};

type EmailVerificationTokenInspection =
  | { status: "already_verified"; alreadyVerified: true; redirect: string }
  | { status: "ready"; alreadyVerified: false }
  | { status: "invalid" | "expired" | "inactive"; alreadyVerified: false; error: string };

async function resolveVerifiedRedirectTarget(
  request: NextRequest,
  verifiedUser: VerifiedUserRedirectSubject,
  requestedRedirect?: string | null,
): Promise<string> {
  const currentToken = request.cookies.get(sessionCookie)?.value;
  let isSameSignedInUser = false;
  if (currentToken) {
    try {
      const currentSession = await verifySession(currentToken);
      isSameSignedInUser = currentSession.userId === verifiedUser.id;
    } catch {
      isSameSignedInUser = false;
    }
  }
  if (!isSameSignedInUser) {
    return "/login?verified=1";
  }

  const skipSetupCookie = request.cookies.get("klick_skip_setup")?.value === "1";
  const hasClientProfile =
    verifiedUser.role !== "CLIENT" ||
    Boolean(
      await db.clientProfile.findFirst({
        where: { userId: verifiedUser.id },
        select: { id: true },
      }),
    );
  const defaultRedirect = getAuthRedirect(verifiedUser, hasClientProfile, skipSetupCookie);
  return getSafeRedirectUrl(requestedRedirect, defaultRedirect, verifiedUser.role);
}

async function inspectEmailVerificationToken(
  token: string | null | undefined,
  request: NextRequest,
  requestedRedirect?: string | null,
): Promise<EmailVerificationTokenInspection> {
  if (!token || token.length < 32) {
    return {
      status: "invalid",
      alreadyVerified: false,
      error: "This verification link is invalid or has expired.",
    };
  }

  const hashed = tokenHash(token);
  const existingToken = await db.apiToken.findUnique({
    where: { tokenHash: hashed },
    select: { userId: true, kind: true, usedAt: true, expiresAt: true },
  });

  if (!existingToken || existingToken.kind !== "EMAIL_VERIFICATION") {
    return {
      status: "invalid",
      alreadyVerified: false,
      error: "This verification link is invalid or has expired.",
    };
  }

  const user = await db.user.findUnique({
    where: { id: existingToken.userId },
    select: {
      id: true,
      role: true,
      emailVerifiedAt: true,
      isActive: true,
      lastLoginAt: true,
      professionalCategory: true,
      professionalLatitude: true,
      professionalLongitude: true,
    },
  });

  if (!user) {
    return {
      status: "invalid",
      alreadyVerified: false,
      error: "This verification link is invalid or has expired.",
    };
  }

  if (!user.isActive) {
    return {
      status: "inactive",
      alreadyVerified: false,
      error: "This account is unavailable or inactive.",
    };
  }

  if (user.emailVerifiedAt) {
    const redirect = await resolveVerifiedRedirectTarget(request, user, requestedRedirect);
    return {
      status: "already_verified",
      alreadyVerified: true,
      redirect,
    };
  }

  if (!existingToken.usedAt && existingToken.expiresAt > new Date()) {
    return { status: "ready", alreadyVerified: false };
  }

  return {
    status: "expired",
    alreadyVerified: false,
    error: "This verification link is invalid or has expired.",
  };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ action: string }> },
) {
  const { action } = await params;
  if (action === "google") {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const configuredCallback = process.env.GOOGLE_CALLBACK_URL?.trim();
    const appOrigin = publicAppOrigin(request);
    const defaultCallback = `${appOrigin}/api/auth/google`;
    const callbackUrl = configuredCallback || defaultCallback;

    const intent = request.nextUrl.searchParams.get("intent") === "register" ? "register" : "login";

    if (!clientId || !clientSecret) {
      return NextResponse.redirect(
        new URL(
          `${intent === "register" ? "/signup" : "/login"}?oauthError=google-not-configured`,
          appOrigin,
        ),
      );
    }

    const savedCookie = verifyGoogleOAuthCookie(request.cookies.get("servio_google_oauth")?.value);
    const oauthIntent = savedCookie?.intent === "register" ? "register" : "login";
    const errorRedirectPath = oauthIntent === "register" ? "/signup" : "/login";

    const oauthError = request.nextUrl.searchParams.get("error");
    if (oauthError) {
      const response = NextResponse.redirect(
        new URL(`${errorRedirectPath}?oauthError=${encodeURIComponent(oauthError)}`, appOrigin),
      );
      response.cookies.set("servio_google_oauth", "", { httpOnly: true, path: "/", maxAge: 0 });
      return response;
    }

    const code = request.nextUrl.searchParams.get("code");
    if (!code) {
      const role =
        request.nextUrl.searchParams.get("role") === "PROFESSIONAL" ? "PROFESSIONAL" : "CLIENT";
      const nextPath = request.nextUrl.searchParams.get("next");
      const termsParam = request.nextUrl.searchParams.get("termsAccepted");
      const termsAccepted = termsParam === "1" || termsParam === "true";
      const state = randomBytes(24).toString("hex");
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", callbackUrl);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", "openid email profile");
      url.searchParams.set("prompt", "select_account");
      url.searchParams.set("state", state);
      const response = NextResponse.redirect(url);
      response.cookies.set(
        "servio_google_oauth",
        signGoogleOAuthCookie({ state, intent, role, nextPath, callbackUrl, termsAccepted }),
        {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: 600,
        },
      );
      return response;
    }

    try {
      const saved = verifyGoogleOAuthCookie(request.cookies.get("servio_google_oauth")?.value);
      if (!saved || !saved.state || saved.state !== request.nextUrl.searchParams.get("state")) {
        throw new Error("Invalid OAuth state");
      }

      let activeCallbackUrl = saved.callbackUrl || callbackUrl;

      let tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: activeCallbackUrl,
          grant_type: "authorization_code",
        }),
      });

      let tokenData = (await tokenResponse.json().catch(() => ({}))) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };

      // If redirect_uri mismatch occurred, retry with alternate canonical path (/api/v1/auth/google <-> /api/auth/google)
      if (!tokenResponse.ok && tokenData.error === "redirect_uri_mismatch") {
        const alternateCallbackUrl = activeCallbackUrl.includes("/api/v1/auth/google")
          ? activeCallbackUrl.replace("/api/v1/auth/google", "/api/auth/google")
          : activeCallbackUrl.replace("/api/auth/google", "/api/v1/auth/google");

        if (alternateCallbackUrl !== activeCallbackUrl) {
          const retryResponse = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              code,
              client_id: clientId,
              client_secret: clientSecret,
              redirect_uri: alternateCallbackUrl,
              grant_type: "authorization_code",
            }),
          });
          const retryData = (await retryResponse.json().catch(() => ({}))) as typeof tokenData;
          if (retryResponse.ok && retryData.access_token) {
            tokenResponse = retryResponse;
            tokenData = retryData;
            activeCallbackUrl = alternateCallbackUrl;
          }
        }
      }

      if (!tokenResponse.ok || !tokenData.access_token) {
        console.error("[Google OAuth Token Error]", {
          status: tokenResponse.status,
          error: tokenData.error,
          description: tokenData.error_description,
          activeCallbackUrl,
        });
        throw new Error(
          `Google token exchange failed: ${tokenData.error || "unknown"} - ${tokenData.error_description || "no description"}`,
        );
      }

      const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = (await profileResponse.json()) as {
        sub?: string;
        email?: string;
        given_name?: string;
        family_name?: string;
        name?: string;
        picture?: string;
        email_verified?: boolean;
      };
      if (!profileResponse.ok || !profile.sub || !profile.email || profile.email_verified !== true) {
        throw new Error("Could not read Google profile");
      }

      const normalizedEmail = profile.email.trim().toLowerCase();
      let user = await db.user.findFirst({
        where: {
          OR: [
            { googleId: profile.sub },
            { email: { equals: normalizedEmail, mode: "insensitive" } },
          ],
        },
      });

      const names = (profile.name ?? "New User").trim().split(/\s+/, 2);
      const rawFirst = sanitizePersonName(profile.given_name ?? names[0] ?? "New");
      const rawLast = sanitizePersonName(profile.family_name ?? names[1] ?? "");
      const firstName = capitalizeWords(rawFirst) || "New";
      const lastName = capitalizeWords(rawLast) || "";
      const avatarUrl = profile.picture?.trim() || null;

      let createdAccount = false;
      if (!user) {
        if (oauthIntent !== "register") {
          const response = NextResponse.redirect(
            new URL("/login?oauthError=account-not-registered", appOrigin),
          );
          response.cookies.set("servio_google_oauth", "", { httpOnly: true, path: "/", maxAge: 0 });
          return response;
        }
        if (!saved.termsAccepted) {
          const response = NextResponse.redirect(
            new URL("/signup?oauthError=terms-required", appOrigin),
          );
          response.cookies.set("servio_google_oauth", "", { httpOnly: true, path: "/", maxAge: 0 });
          return response;
        }
        const allowedSignupRole: "CLIENT" | "PROFESSIONAL" =
          saved.role === "PROFESSIONAL" ? "PROFESSIONAL" : "CLIENT";
        user = await db.user.create({
          data: {
            googleId: profile.sub,
            authProvider: "GOOGLE",
            email: normalizedEmail,
            firstName,
            lastName,
            avatarUrl,
            role: allowedSignupRole,
            emailVerifiedAt: new Date(),
          },
        });
        createdAccount = true;
      } else {
        if (!user.isActive) {
          const response = NextResponse.redirect(
            new URL(`${errorRedirectPath}?oauthError=account-inactive`, appOrigin),
          );
          response.cookies.set("servio_google_oauth", "", { httpOnly: true, path: "/", maxAge: 0 });
          return response;
        }
        if (user.role === "ADMIN") {
          const response = NextResponse.redirect(
            new URL(`${errorRedirectPath}?oauthError=admin-oauth-disabled`, appOrigin),
          );
          response.cookies.set("servio_google_oauth", "", { httpOnly: true, path: "/", maxAge: 0 });
          return response;
        }
        // Prevent silent takeover of an existing LOCAL password account via email match alone
        if (!user.googleId && user.authProvider === "LOCAL") {
          const redirectUrl = new URL(`${errorRedirectPath}?oauthError=use-password-login`, appOrigin);
          redirectUrl.searchParams.set("email", user.email);
          const response = NextResponse.redirect(redirectUrl);
          response.cookies.set("servio_google_oauth", "", { httpOnly: true, path: "/", maxAge: 0 });
          return response;
        }
        // Do not directly log in from the register page when the Google account already exists
        if (oauthIntent === "register") {
          const redirectUrl = new URL("/signup?oauthError=already-registered", appOrigin);
          redirectUrl.searchParams.set("email", user.email);
          if (saved.nextPath && isAllowedRedirect(saved.nextPath, user.role)) {
            redirectUrl.searchParams.set("next", saved.nextPath.trim());
          }
          const response = NextResponse.redirect(redirectUrl);
          response.cookies.set("servio_google_oauth", "", { httpOnly: true, path: "/", maxAge: 0 });
          return response;
        }
        const updateData: {
          googleId?: string;
          authProvider?: string;
          emailVerifiedAt?: Date;
          avatarUrl?: string;
        } = {};
        if (!user.googleId) {
          updateData.googleId = profile.sub;
        }
        if (!user.emailVerifiedAt) {
          updateData.emailVerifiedAt = new Date();
        }
        if (!user.avatarUrl && avatarUrl) {
          updateData.avatarUrl = avatarUrl;
        }
        if (Object.keys(updateData).length > 0) {
          user = await db.user.update({
            where: { id: user.id },
            data: updateData,
          });
        }
      }

      if (createdAccount && user.role !== "ADMIN") {
        await notifyAdminsOfNewAccount(user);
        await sendWelcomeToUserIfNeeded(user);
      }

      const hasClientProfile =
        user.role === "CLIENT"
          ? Boolean(
              await db.clientProfile.findFirst({
                where: { userId: user.id },
                select: { id: true },
              }),
            )
          : false;

      const defaultRedirect = getAuthRedirect(
        user,
        hasClientProfile,
        !createdAccount && request.cookies.get("klick_skip_setup")?.value === "1",
      );
      const safeRedirect = getSafeRedirectUrl(saved.nextPath, defaultRedirect, user.role);

      const response = NextResponse.redirect(new URL(safeRedirect, appOrigin));
      response.cookies.set(
        sessionCookie,
        await createSession(
          {
            userId: user.id,
            role: user.role,
            emailVerifiedAt: user.emailVerifiedAt,
          },
          { updateLastLogin: !createdAccount },
        ),
        sessionOptions,
      );
      response.cookies.set("servio_google_oauth", "", { httpOnly: true, path: "/", maxAge: 0 });
      if (createdAccount) {
        response.cookies.set("klick_skip_setup", "", { path: "/", maxAge: 0 });
      }
      return response;
    } catch (err) {
      logServerError("auth.google.oauth", err);
      const response = NextResponse.redirect(
        new URL(`${errorRedirectPath}?oauthError=google-failed`, appOrigin),
      );
      response.cookies.set("servio_google_oauth", "", { httpOnly: true, path: "/", maxAge: 0 });
      return response;
    }
  }

  if (action === "me") {
    const authHeader = request.headers.get("authorization");
    const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const cookieHeader = request.headers.get("cookie") ?? "";
    const tokenMatch = cookieHeader.match(new RegExp(`${sessionCookie}=([^;]+)`));
    const token = bearerToken || tokenMatch?.[1];
    if (!token) {
      return NextResponse.json({ user: null });
    }
    try {
      const session = await verifySession(token);
      return NextResponse.json({
        user: {
          id: String(session.userId),
          role: session.role,
          firstName: session.firstName,
          lastName: session.lastName,
          email: session.email,
          emailVerifiedAt: session.emailVerifiedAt,
          avatarUrl: session.avatarUrl,
        },
      });
    } catch {
      return NextResponse.json({ user: null });
    }
  }

  if (action === "verify-email") {
    const tokenParam = request.nextUrl.searchParams.get("token")?.trim() ?? "";
    const redirectParam = request.nextUrl.searchParams.get("redirect")?.trim() || null;
    const rateKey = buildRateLimitKey(
      "verify-email-status",
      request,
      tokenParam ? tokenHash(tokenParam).slice(0, 16) : null,
    );
    if (!rateLimit(rateKey, 60, 60_000)) {
      return safe("Too many attempts. Please try again shortly.", 429);
    }
    try {
      const inspection = await inspectEmailVerificationToken(tokenParam, request, redirectParam);
      return NextResponse.json(inspection, {
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      logServerError("auth.email_verification_status.failed", error);
      return safe("Unable to check verification link right now.", 500);
    }
  }

  if (["login", "register", "send-phone-otp", "verify-phone", "check-availability"].includes(action)) {
    return NextResponse.json(
      {
        error: "METHOD_NOT_ALLOWED",
        message: `HTTP GET is not supported on /api/auth/${action}. You must send an HTTP POST request with a JSON payload.`,
        requiredMethod: "POST",
        endpoint: `/api/auth/${action}`,
        expectedHeaders: { "Content-Type": "application/json" },
        exampleBody:
          action === "login"
            ? { email: "user@example.com", password: "YourPassword123!" }
            : action === "register"
              ? { firstName: "John", lastName: "Doe", email: "user@example.com", password: "Password123!", role: "CLIENT", terms: true }
              : undefined,
      },
      { status: 405, headers: { Allow: "POST" } },
    );
  }

  return safe("Not found", 404);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ action: string }> },
) {
  const { action } = await params;
  const body = await request.json().catch(() => null);
  // Scope rate-limit buckets per subject (email, phone, or token hash) as well as client IP
  // so distinct callers never collide onto one shared bucket when proxy IP headers are absent.
  const authSubject =
    typeof body?.email === "string" && body.email.trim()
      ? body.email.trim().toLowerCase()
      : typeof body?.phone === "string" && body.phone.trim()
        ? body.phone.trim()
        : typeof body?.token === "string" && body.token.trim()
          ? tokenHash(body.token.trim()).slice(0, 16)
          : null;
  const rateLimitKey = buildRateLimitKey(action, request, authSubject);
  const rateAllowed =
    action === "check-availability" ? rateLimit(rateLimitKey, 60, 60_000) : rateLimit(rateLimitKey);
  if (!rateAllowed) return safe("Too many attempts. Please try again shortly.", 429);
  if (action === "send-phone-otp") {
    const parsed = z
      .object({
        phone: z.string().min(7).max(25),
        role: z.enum(["CLIENT", "PROFESSIONAL"]),
      })
      .refine((value) => isValidInternationalPhoneNumber(value.phone), {
        path: ["phone"],
        message: "Enter a valid phone number for the selected country.",
      })
      .safeParse(body);
    if (!parsed.success) return safe("Enter a valid phone number and account type.");
    const sessionToken = request.cookies.get(sessionCookie)?.value;
    let sessionUserId: number | null = null;
    if (sessionToken) {
      try {
        sessionUserId = (await verifySession(sessionToken)).userId;
      } catch {
        sessionUserId = null;
      }
    }
    const phoneCandidates = phoneLookupCandidates(parsed.data.phone);
    const existingUser = await db.user.findFirst({
      where: {
        phone: { in: phoneCandidates },
        ...(sessionUserId ? { id: { not: sessionUserId } } : {}),
      },
    });
    if (existingUser)
      return NextResponse.json(
        {
          error:
            "This phone number is already registered. Please log in or use a different number.",
        },
        { status: 409 },
      );
    if (
      !rateLimit(`send-phone-otp:${clientKey(request)}:${parsed.data.phone.trim()}`, 3, 10 * 60_000)
    )
      return safe("Too many code requests. Please try again later.", 429);
    const result = await requestPhoneOtp(parsed.data.phone, parsed.data.role);
    if (!result.ok) return safe(result.error, result.status);
    return NextResponse.json({
      success: true,
    });
  }
  if (action === "verify-phone") {
    const parsed = z
      .object({
        phone: z.string().min(7).max(25),
        code: z.string().min(1).max(20),
        role: z.enum(["CLIENT", "PROFESSIONAL"]).optional(),
      })
      .refine((value) => isValidInternationalPhoneNumber(value.phone), {
        path: ["phone"],
        message: "Enter a valid phone number for the selected country.",
      })
      .safeParse(body);
    if (!parsed.success) return safe("Enter a valid phone number, account type, and code.");
    if (
      !rateLimit(`verify-phone:${clientKey(request)}:${parsed.data.phone.trim()}`, 100, 10 * 60_000)
    )
      return safe("Too many verification attempts. Please try again later.", 429);
    let role = parsed.data.role;
    const sessionToken = request.cookies.get(sessionCookie)?.value;
    let session: Awaited<ReturnType<typeof verifySession>> | null = null;
    if (sessionToken) {
      try {
        session = await verifySession(sessionToken);
        role = session.role === "CLIENT" || session.role === "PROFESSIONAL" ? session.role : role;
      } catch {
        session = null;
      }
    }
    if (!role || (session && session.role !== role)) return safe("Your account type is invalid.");
    const verifiedRole = role;
    if (session) {
      const duplicate = await db.user.findFirst({
        where: {
          phone: { in: phoneLookupCandidates(parsed.data.phone) },
          id: { not: session.userId },
        },
        select: { id: true },
      });
      if (duplicate) return safe("This phone number is already registered.", 409);
    }
    const result = await verifyPhoneOtp(parsed.data.phone, parsed.data.code, verifiedRole);
    if (!result.ok) return safe(result.error, result.status);

    if (session) {
      await db.user.update({
        where: { id: session.userId },
        data: { phone: parsed.data.phone.trim(), phoneVerifiedAt: new Date() },
      });
      return NextResponse.json({ success: true });
    }

    const response = NextResponse.json({ success: true });
    response.cookies.set(
      phoneProofCookie,
      await createPhoneVerificationProof(parsed.data.phone, verifiedRole),
      phoneProofCookieOptions,
    );
    return response;
  }
  if (action === "check-availability") {
    const parsed = z
      .object({
        email: z.string().trim().max(254).optional(),
        phone: z.string().min(7).max(25).optional(),
      })
      .refine((value) => !value.phone || isValidInternationalPhoneNumber(value.phone), {
        path: ["phone"],
        message: "Enter a valid phone number for the selected country.",
      })
      .refine((value) => Boolean(value.email || value.phone), {
        message: "Email or phone is required.",
      })
      .safeParse(body);
    if (!parsed.success) {
      return safe("Enter a valid email or phone number.");
    }
    const fields: Record<string, string> = {};
    if (parsed.data.email) {
      if (!isValidEmailFormat(parsed.data.email)) {
        fields.email = "Enter a valid email address.";
      } else if (!(await hasValidEmailDomain(parsed.data.email))) {
        fields.email = "This email domain does not exist. Enter a valid email address.";
      }
      // Deliberately avoid leaking whether an email is already registered (anti-enumeration).
    }
    // Deliberately avoid leaking whether a phone number is already registered (anti-enumeration).
    return NextResponse.json({ fields }, { status: 200 });
  }

  if (action === "register") {
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      const fields = Object.fromEntries(
        parsed.error.issues.map((issue) => [String(issue.path[0] ?? "form"), issue.message]),
      );
      return NextResponse.json(
        { error: "Please correct the highlighted fields.", fields },
        { status: 400 },
      );
    }
    const data = parsed.data;
    if (!isValidEmailFormat(data.email) || !(await hasValidEmailDomain(data.email))) {
      return NextResponse.json(
        {
          error: "Please enter a valid email address.",
          fields: { email: "This email domain does not exist. Enter a valid email address." },
        },
        { status: 400 },
      );
    }
    if (data.phone) {
      const proofToken = request.cookies.get(phoneProofCookie)?.value;
      const hasProof = await hasValidPhoneVerificationProof(proofToken, data.phone, data.role);
      if (!hasProof) {
        return NextResponse.json(
          {
            error: "Phone verification is required before completing registration.",
            fields: { phone: "Please verify your phone number via OTP first." },
          },
          { status: 403 },
        );
      }
    }
    const normalizedEmail = data.email.trim().toLowerCase();
    const existingEmailUser = await db.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: "insensitive" } },
    });
    const existingPhoneUser = data.phone
      ? await db.user.findFirst({ where: { phone: data.phone } })
      : null;
    if (existingEmailUser || existingPhoneUser) {
      // Return a uniform response to avoid account enumeration via registration.
      return NextResponse.json(
        {
          success: true,
          message:
            "If this email is eligible, a verification link has been sent. If you already have an account, please sign in or reset your password.",
          email: normalizedEmail,
          redirect: `/verify?email=${encodeURIComponent(normalizedEmail)}&sent=1`,
        },
        { status: 202 },
      );
    }
    const firstName = capitalizeWords(data.firstName.trim()) || data.firstName.trim();
    const lastName = capitalizeWords(data.lastName.trim()) || data.lastName.trim();
    const user = await db.user.create({
      data: {
        firstName,
        lastName,
        email: normalizedEmail,
        phone: data.phone?.trim() || undefined,
        phoneVerifiedAt: data.phone ? new Date() : null,
        passwordHash: await bcrypt.hash(data.password, 12),
        role: data.role,
      },
    });
    // Notify admins on signup; send the user's Welcome ("Complete Your Profile") email only
    // after email verification completes so clicking it never bounces back to /verify.
    enqueueBackgroundJob(
      "notifications.new_account",
      () => notifyAdminsOfNewAccount(user),
      { userId: user.id },
    );
    const raw = await createEmailVerificationToken(user.id);
    const userName =
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.firstName || "there";
    const verificationEmailPromise = sendEmailVerificationLink(
      user.email,
      raw,
      publicAppOrigin(request),
      userName,
    ).catch((error) => {
      logServerError("email.verification.failed", error, { userId: user.id });
    });
    await Promise.race([
      verificationEmailPromise,
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
    const response = NextResponse.json(
      {
        success: true,
        redirect: `/verify?email=${encodeURIComponent(user.email)}&sent=1`,
        email: user.email,
      },
      { status: 201 },
    );
    response.cookies.set(
      sessionCookie,
      await createSession({ userId: user.id, role: user.role }, { updateLastLogin: false }),
      sessionOptions,
    );
    response.cookies.set(phoneProofCookie, "", { ...phoneProofCookieOptions, maxAge: 0 });
    response.cookies.set("klick_skip_setup", "", { path: "/", maxAge: 0 });
    return response;
  }
  if (action === "login") {
    const parsed = credentials.safeParse(body);
    if (!parsed.success) return safe("Invalid email or password.", 401);
    const email = parsed.data.email.trim().toLowerCase();
    const user = await db.user.findUnique({ where: { email } });
    if (!user) return safe("Invalid email or password.", 401);
    if (isAccountLocked(user)) {
      return safe(ACCOUNT_LOCKED_MESSAGE, 429);
    }
    if (!user.passwordHash) {
      if (!user.isActive) {
        clearRateLimit(rateLimitKey);
        return safe(DISABLED_ACCOUNT_MESSAGE, 403);
      }
      if (user.authProvider === "GOOGLE" || Boolean(user.googleId)) {
        return NextResponse.json(
          {
            code: "GOOGLE_ACCOUNT_NO_PASSWORD",
            error:
              "You registered with Google. Please continue with Google to sign in, or set/change your password using Forgot password.",
          },
          { status: 400 },
        );
      }
      return safe("Invalid email or password.", 401);
    }
    if (!(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      const locked = await recordFailedLoginAttempt(user.id);
      return safe(locked ? ACCOUNT_LOCKED_MESSAGE : "Invalid email or password.", locked ? 429 : 401);
    }
    if (!user.isActive) {
      clearRateLimit(rateLimitKey);
      return safe(DISABLED_ACCOUNT_MESSAGE, 403);
    }

    const isFirstLogin = !user.lastLoginAt;
    const skipSetupCookie = request.cookies.get("klick_skip_setup")?.value === "1";
    const hasClientProfile =
      user.role !== "CLIENT" ||
      Boolean(
        await db.clientProfile.findFirst({ where: { userId: user.id }, select: { id: true } }),
      );
    const nextRedirect = getAuthRedirect(user, hasClientProfile, skipSetupCookie);

    if (!user.emailVerifiedAt) {
      const response = NextResponse.json(
        {
          error: "EMAIL_NOT_VERIFIED",
          message: "Please verify your email before signing in.",
          redirect: "/verify",
        },
        { status: 403 },
      );
      return response;
    }

    await db.$transaction([
      db.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date(), failedLoginAttempts: 0, lockedUntil: null },
      }),
      ...(isFirstLogin
        ? [
            db.userNotification.create({
              data: {
                userId: user.id,
                type: user.role === "PROFESSIONAL" ? "WELCOME_PROFESSIONAL" : "WELCOME_CLIENT",
                title:
                  user.role === "PROFESSIONAL"
                    ? "Welcome to your professional dashboard"
                    : "Welcome to Klick-Pro",
                description:
                  user.role === "PROFESSIONAL"
                    ? "Your profile is ready. Update your setup and start getting matched with clients."
                    : "Your account is ready. Start exploring professionals or post your first project.",
                href: user.role === "PROFESSIONAL" ? "/professional-home" : "/dashboard",
              },
            }),
          ]
        : []),
    ]);

    clearRateLimit(rateLimitKey);
    const sessionToken = await createSession({ userId: user.id, role: user.role });
    const includeApiToken =
      request.headers.get("x-api-client") === "1" ||
      (request.headers.get("user-agent") ?? "").includes("Postman");
    const response = NextResponse.json({
      success: true,
      redirect: nextRedirect,
      ...(includeApiToken ? { token: sessionToken } : {}),
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
    });
    response.cookies.set(sessionCookie, sessionToken, sessionOptions);
    return response;
  }
  if (action === "send-phone-login-otp") {
    const parsed = z
      .object({ phone: z.string().min(7).max(25) })
      .refine((value) => isValidInternationalPhoneNumber(value.phone), {
        path: ["phone"],
        message: "Enter a valid phone number.",
      })
      .safeParse(body);
    if (!parsed.success) return safe("Enter a valid phone number.");
    const user = await db.user.findFirst({
      where: { phone: { in: phoneLookupCandidates(parsed.data.phone) }, deleteUser: 0 },
      select: { role: true, isActive: true, phone: true },
    });
    if (!user || (user.role !== "CLIENT" && user.role !== "PROFESSIONAL") || !user.isActive) {
      return NextResponse.json({
        success: true,
        message: "If an account is registered with this phone number, a verification code has been sent.",
      });
    }
    const result = await requestPhoneOtp(user.phone ?? parsed.data.phone, user.role);
    if (!result.ok) return safe(result.error, result.status);
    return NextResponse.json({
      success: true,
    });
  }
  if (action === "login-phone") {
    const parsed = z
      .object({ phone: z.string().min(7).max(25), code: z.string().min(1).max(20) })
      .refine((value) => isValidInternationalPhoneNumber(value.phone), {
        path: ["phone"],
        message: "Enter a valid phone number.",
      })
      .safeParse(body);
    if (!parsed.success) return safe("Enter a valid phone number and code.", 401);
    const user = await db.user.findFirst({
      where: { phone: { in: phoneLookupCandidates(parsed.data.phone) }, deleteUser: 0 },
    });
    if (!user || (user.role !== "CLIENT" && user.role !== "PROFESSIONAL"))
      return safe("Invalid phone number or verification code.", 401);
    const result = await verifyPhoneOtp(user.phone ?? parsed.data.phone, parsed.data.code, user.role);
    if (!result.ok) return safe(result.error, result.status);
    if (!user.isActive) return safe(DISABLED_ACCOUNT_MESSAGE, 403);
    const skipSetupCookie = request.cookies.get("klick_skip_setup")?.value === "1";
    const hasClientProfile =
      user.role !== "CLIENT" ||
      Boolean(
        await db.clientProfile.findFirst({ where: { userId: user.id }, select: { id: true } }),
      );
    const nextRedirect = getAuthRedirect(user, hasClientProfile, skipSetupCookie);
    if (!user.emailVerifiedAt)
      return NextResponse.json(
        {
          error: "EMAIL_NOT_VERIFIED",
          message: "Please verify your email before signing in.",
          redirect: "/verify",
        },
        { status: 403 },
      );
    const response = NextResponse.json({ success: true, redirect: nextRedirect });
    response.cookies.set(
      sessionCookie,
      await createSession({ userId: user.id, role: user.role }),
      sessionOptions,
    );
    return response;
  }
  if (action === "login-phone-password") {
    const parsed = z
      .object({ phone: z.string().min(7).max(25), password: z.string().min(1) })
      .refine((value) => isValidInternationalPhoneNumber(value.phone), {
        path: ["phone"],
        message: "Enter a valid phone number.",
      })
      .safeParse(body);
    if (!parsed.success) return safe("Enter a valid phone number and password.", 401);
    const user = await db.user.findFirst({
      where: { phone: { in: phoneLookupCandidates(parsed.data.phone) } },
    });
    if (user && isAccountLocked(user)) {
      return safe(ACCOUNT_LOCKED_MESSAGE, 429);
    }
    if (
      !user ||
      (user.role !== "CLIENT" && user.role !== "PROFESSIONAL") ||
      !user.passwordHash ||
      !(await bcrypt.compare(parsed.data.password, user.passwordHash))
    ) {
      if (user && (user.role === "CLIENT" || user.role === "PROFESSIONAL")) {
        const locked = await recordFailedLoginAttempt(user.id);
        if (locked) return safe(ACCOUNT_LOCKED_MESSAGE, 429);
      }
      return safe("Invalid phone number or password.", 401);
    }
    if (!user.isActive) return safe(DISABLED_ACCOUNT_MESSAGE, 403);
    clearRateLimit(rateLimitKey);
    await clearFailedLoginAttempts(user.id);
    const skipSetupCookie = request.cookies.get("klick_skip_setup")?.value === "1";
    const hasClientProfile =
      user.role !== "CLIENT" ||
      Boolean(
        await db.clientProfile.findFirst({ where: { userId: user.id }, select: { id: true } }),
      );
    const nextRedirect = getAuthRedirect(user, hasClientProfile, skipSetupCookie);
    if (!user.emailVerifiedAt) {
      return NextResponse.json(
        {
          error:
            "You are registered, but your email is not confirmed. Please confirm your email before continuing.",
          redirect: nextRedirect,
        },
        { status: 403 },
      );
    }
    const response = NextResponse.json({ success: true, redirect: nextRedirect });
    response.cookies.set(
      sessionCookie,
      await createSession({ userId: user.id, role: user.role }),
      sessionOptions,
    );
    return response;
  }
  if (action === "logout") {
    const token = request.cookies.get(sessionCookie)?.value;
    if (token) {
      try {
        await revokeSession(token);
      } catch {
        return safe("Unable to sign out right now.", 500);
      }
    }
    const response = NextResponse.json({ success: true });
    response.cookies.set(sessionCookie, "", { ...sessionOptions, maxAge: 0 });
    return response;
  }
  if (action === "update-email") {
    const parsed = z.object({ email: z.string().email() }).safeParse(body);
    if (!parsed.success) return safe("Enter a valid email address.");
    const token = request.cookies.get(sessionCookie)?.value;
    if (!token) return safe("Please sign in again.", 401);
    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    if (!isValidEmailFormat(normalizedEmail) || !(await hasValidEmailDomain(normalizedEmail))) {
      return safe("Please enter a valid email address with an active domain.");
    }
    try {
      const session = await verifySession(token);
      const user = await db.user.findUniqueOrThrow({ where: { id: session.userId } });
      if (!user.isActive || (user.role !== "CLIENT" && user.role !== "PROFESSIONAL")) {
        return safe("Account cannot update email via this endpoint.", 403);
      }
      if (user.emailVerifiedAt) {
        return safe("Email is already verified and cannot be changed here.", 403);
      }
      const existingEmailUser = await db.user.findFirst({
        where: { email: { equals: normalizedEmail, mode: "insensitive" } },
      });
      if (existingEmailUser && existingEmailUser.id !== user.id) {
        return NextResponse.json(
          {
            error: "Unable to use this email address. Please try a different email.",
            fields: { email: "Unable to use this email address." },
          },
          { status: 400 },
        );
      }
      const raw = randomBytes(32).toString("hex");
      await db.$transaction([
        db.apiToken.updateMany({
          where: {
            userId: user.id,
            kind: "EMAIL_VERIFICATION",
            usedAt: null,
          },
          data: { usedAt: new Date() },
        }),
        db.user.update({
          where: { id: user.id },
          data: { email: normalizedEmail, emailVerifiedAt: null },
        }),
        db.apiToken.create({
          data: {
            userId: user.id,
            tokenHash: tokenHash(raw),
            kind: "EMAIL_VERIFICATION",
            expiresAt: new Date(Date.now() + 10 * 60 * 1000), // strictly 10 minutes
          },
        }),
      ]);
      const userName =
        [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
        user.firstName ||
        "there";
      await sendEmailVerificationLink(normalizedEmail, raw, publicAppOrigin(request), userName);
      return NextResponse.json({
        success: true,
        message: "Email updated. A new confirmation link has been sent.",
        email: normalizedEmail,
      });
    } catch {
      return safe("Unable to update your email.", 500);
    }
  }

  if (action === "resend-verification") {
    const token = request.cookies.get(sessionCookie)?.value;
    let targetUser: {
      id: number;
      email: string;
      firstName: string | null;
      lastName: string | null;
      emailVerifiedAt: Date | null;
    } | null = null;
    if (token) {
      try {
        const session = await verifySession(token);
        targetUser = await db.user.findUnique({
          where: { id: session.userId },
          select: { id: true, email: true, firstName: true, lastName: true, emailVerifiedAt: true },
        });
      } catch {
        // Fall back to body.email below
      }
    }
    if (
      !targetUser &&
      typeof body === "object" &&
      body !== null &&
      "email" in body &&
      typeof body.email === "string"
    ) {
      const email = body.email.trim().toLowerCase();
      targetUser = await db.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" }, isActive: true, deleteUser: 0 },
        select: { id: true, email: true, firstName: true, lastName: true, emailVerifiedAt: true },
      });
    }
    if (!targetUser) {
      return NextResponse.json({
        success: true,
        message: "If an account exists with that email, a verification link has been sent.",
      });
    }
    try {
      if (targetUser.emailVerifiedAt) return NextResponse.json({ success: true });

      // 1. Enforce 60-second cooldown between resends
      const latestToken = await db.apiToken.findFirst({
        where: {
          userId: targetUser.id,
          kind: "EMAIL_VERIFICATION",
        },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });

      if (latestToken) {
        const elapsedMs = Date.now() - latestToken.createdAt.getTime();
        if (elapsedMs < 60_000) {
          const retryAfterSec = Math.ceil((60_000 - elapsedMs) / 1000);
          return NextResponse.json(
            {
              error: `Please wait ${retryAfterSec} second${retryAfterSec === 1 ? "" : "s"} before requesting another verification link.`,
              retryAfter: retryAfterSec,
            },
            { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
          );
        }
      }

      // 2. Cap requests at 5 per email per hour
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const hourlyCount = await db.apiToken.count({
        where: {
          userId: targetUser.id,
          kind: "EMAIL_VERIFICATION",
          createdAt: { gte: oneHourAgo },
        },
      });

      if (hourlyCount >= 5) {
        return NextResponse.json(
          {
            error: "Too many verification link requests. You can request up to 5 links per hour. Please check your spam folder or try again later.",
          },
          { status: 429 },
        );
      }

      const raw = await createEmailVerificationToken(targetUser.id);
      const userName =
        [targetUser.firstName, targetUser.lastName].filter(Boolean).join(" ").trim() ||
        targetUser.firstName ||
        "there";
      const resendEmailPromise = sendEmailVerificationLink(
        targetUser!.email,
        raw,
        publicAppOrigin(request),
        userName,
      ).catch((error) => {
        logServerError("email.verification.resend_failed", error, { userId: targetUser.id });
      });
      await Promise.race([
        resendEmailPromise,
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);
      return NextResponse.json({
        success: true,
        message: "A new verification link has been sent to your email.",
      });
    } catch {
      return safe("Unable to send a new verification code.", 500);
    }
  }
  if (action === "forgot-password") {
    const parsed = z.object({ email: z.string().email() }).safeParse(body);
    if (!parsed.success) return safe("Please enter a valid email address.", 400);
    const email = parsed.data.email.trim().toLowerCase();
    if (!rateLimit(`forgot-password:${clientKey(request)}:${email}`, 5, 10 * 60_000)) {
      return safe("Too many reset requests. Please try again later.", 429);
    }
    const user = await db.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    const genericResetResponse = {
      success: true,
      message: "If an account exists with that email, a password reset link has been sent.",
    };
    if (!user || !user.isActive) {
      return NextResponse.json(genericResetResponse, { status: 200 });
    }
    const raw = randomBytes(32).toString("hex");
    await db.$transaction([
      db.apiToken.updateMany({
        where: { userId: user.id, kind: "PASSWORD_RESET", usedAt: null },
        data: { usedAt: new Date() },
      }),
      db.apiToken.create({
        data: {
          userId: user.id,
          tokenHash: tokenHash(raw),
          kind: "PASSWORD_RESET",
          expiresAt: new Date(Date.now() + 3600000),
        },
      }),
    ]);
    const userName =
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.firstName || "there";
    const appOrigin = publicAppOrigin(request);
    const resetUrl = `${appOrigin}/reset-password?token=${encodeURIComponent(raw)}`;
    enqueueBackgroundJob(
      "email.password-reset",
      () =>
        sendAuthEmail(
          user.email,
          "Reset your Klick-Pro account password",
          "Password Reset Request",
          resetUrl,
          "Reset My Password",
          {
            templateKey: "auth_password_reset",
            userName,
            appOrigin,
            variables: {
              user_name: userName,
              reset_token: raw,
            },
          },
        ),
      { userId: user.id },
    );
    return NextResponse.json(genericResetResponse, { status: 200 });
  }
  if (action === "forgot-password-phone") {
    const parsed = z.object({ phone: z.string().min(7).max(25) }).safeParse(body);
    if (!parsed.success) return safe("Enter a valid phone number.", 400);
    const phone = parsed.data.phone.trim();
    if (!rateLimit(`forgot-password-phone:${clientKey(request)}:${phone}`, 3, 10 * 60_000))
      return safe("Too many code requests. Please try again later.", 429);
    const user = await db.user.findFirst({
      where: { phone: { in: phoneLookupCandidates(phone) } },
    });
    const genericPhoneResponse = {
      success: true,
      message: "If an account exists with that phone number, a verification code has been sent.",
    };
    if (!user || !user.isActive || (user.role !== "CLIENT" && user.role !== "PROFESSIONAL")) {
      return NextResponse.json(genericPhoneResponse, { status: 200 });
    }
    const result = await requestPhoneOtp(user.phone ?? phone, user.role);
    if (!result.ok) return safe(result.error, result.status);
    return NextResponse.json(genericPhoneResponse, { status: 200 });
  }
  if (action === "verify-forgot-password-phone") {
    const parsed = z
      .object({ phone: z.string().min(7).max(25), code: z.string().min(1).max(20) })
      .safeParse(body);
    if (!parsed.success) return safe("Enter a valid phone number and code.");
    const phone = parsed.data.phone.trim();
    if (!rateLimit(`verify-forgot-password-phone:${clientKey(request)}:${phone}`, 100, 10 * 60_000))
      return safe("Too many verification attempts. Please try again later.", 429);
    const user = await db.user.findFirst({
      where: { phone: { in: phoneLookupCandidates(phone) }, isActive: true },
    });
    if (!user || (user.role !== "CLIENT" && user.role !== "PROFESSIONAL"))
      return safe("That verification code is invalid or has expired.");
    const result = await verifyPhoneOtp(user.phone ?? phone, parsed.data.code, user.role);
    if (!result.ok) return safe(result.error, result.status);
    const raw = randomBytes(32).toString("hex");
    await db.apiToken.create({
      data: {
        userId: user.id,
        tokenHash: tokenHash(raw),
        kind: "PASSWORD_RESET",
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });
    return NextResponse.json({ success: true, token: raw });
  }
  if (action === "verify-email") {
    try {
      const parsed = z
        .object({
          token: z.string().min(32),
          redirect: z.string().optional(),
        })
        .safeParse(body);
      if (!parsed.success) return safe("This verification link is invalid or has expired.");

      const hashed = tokenHash(parsed.data.token);

      // Atomic single-use burn: update usedAt only if not already consumed and not expired
      const updated = await db.apiToken.updateMany({
        where: {
          tokenHash: hashed,
          kind: "EMAIL_VERIFICATION",
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { usedAt: new Date() },
      });

      if (updated.count === 0) {
        const inspection = await inspectEmailVerificationToken(
          parsed.data.token,
          request,
          parsed.data.redirect,
        );
        if (inspection.status === "already_verified") {
          return NextResponse.json({
            success: true,
            alreadyVerified: true,
            redirect: inspection.redirect,
          });
        }
        if (inspection.status === "inactive") {
          return safe(inspection.error, 403);
        }
        return safe("This verification link is invalid or has expired.", 400);
      }

      const tokenRecord = await db.apiToken.findUnique({
        where: { tokenHash: hashed },
        select: { userId: true },
      });

      if (!tokenRecord) {
        return safe("This verification link is invalid or has expired.", 400);
      }

      const existingUser = await db.user.findUnique({
        where: { id: tokenRecord.userId },
        select: { emailVerifiedAt: true, isActive: true },
      });
      if (!existingUser || !existingUser.isActive) {
        return safe("This account is unavailable or inactive.", 403);
      }

      const wasAlreadyVerified = Boolean(existingUser.emailVerifiedAt);
      const user = wasAlreadyVerified
        ? await db.user.findUniqueOrThrow({ where: { id: tokenRecord.userId } })
        : await db.user.update({
            where: { id: tokenRecord.userId },
            data: { emailVerifiedAt: new Date() },
          });

      if (!wasAlreadyVerified && user.role !== "ADMIN") {
        await sendWelcomeToUserIfNeeded(user);
      }

      const skipSetupCookie = request.cookies.get("klick_skip_setup")?.value === "1";
      const hasClientProfile =
        user.role !== "CLIENT" ||
        Boolean(
          await db.clientProfile.findFirst({ where: { userId: user.id }, select: { id: true } }),
        );
      const defaultRedirect = getAuthRedirect(
        { ...user, emailVerifiedAt: user.emailVerifiedAt ?? new Date() },
        hasClientProfile,
        skipSetupCookie,
      );

      // Enforce safe redirects via allowlist
      const safeRedirect = getSafeRedirectUrl(
        parsed.data.redirect,
        defaultRedirect,
        user.role,
      );

      const response = NextResponse.json({
        success: true,
        ...(wasAlreadyVerified ? { alreadyVerified: true } : {}),
        redirect: safeRedirect,
      });
      response.cookies.set(
        sessionCookie,
        await createSession({ userId: user.id, role: user.role }, { updateLastLogin: false }),
        sessionOptions,
      );
      return response;
    } catch (error) {
      logServerError("auth.email_verification.failed", error);
      return safe("Unable to verify your email right now. Please request a new link.", 500);
    }
  }
  if (action === "check-reset-token") {
    const parsed = z.object({ token: z.string().min(32) }).safeParse(body);
    if (!parsed.success) return NextResponse.json({ valid: false });
    const token = await db.apiToken.findFirst({
      where: {
        tokenHash: tokenHash(parsed.data.token),
        kind: "PASSWORD_RESET",
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { userId: true },
    });
    if (!token) return NextResponse.json({ valid: false });
    const activeUser = await db.user.findFirst({
      where: { id: token.userId, isActive: true, deleteUser: 0 },
      select: { id: true },
    });
    return NextResponse.json({ valid: Boolean(activeUser) });
  }
  if (action === "reset-password") {
    const parsed = z
      .object({ token: z.string().min(32), password: passwordSchema })
      .safeParse(body);
    if (!parsed.success) {
      const tokenValid = z.string().min(32).safeParse(body?.token).success;
      return safe(
        tokenValid
          ? PASSWORD_POLICY_SUMMARY
          : "Invalid or expired link.",
      );
    }
    const token = await db.apiToken.findFirst({
      where: {
        tokenHash: tokenHash(parsed.data.token),
        kind: "PASSWORD_RESET",
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!token) return safe("Invalid or expired link.");
    const activeUser = await db.user.findFirst({
      where: { id: token.userId, isActive: true, deleteUser: 0 },
      select: { id: true },
    });
    if (!activeUser) return safe("Invalid or expired link.");
    const newPasswordHash = await bcrypt.hash(parsed.data.password, 12);
    try {
      await db.$transaction(async (tx) => {
        const claimed = await tx.apiToken.updateMany({
          where: { id: token.id, usedAt: null, expiresAt: { gt: new Date() } },
          data: { usedAt: new Date() },
        });
        if (claimed.count !== 1) {
          throw new Error("TOKEN_ALREADY_USED");
        }
        await tx.user.update({
          where: { id: token.userId },
          data: { passwordHash: newPasswordHash, failedLoginAttempts: 0, lockedUntil: null },
        });
        await tx.session.updateMany({
          where: { userId: token.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      });
    } catch (error) {
      if (error instanceof Error && error.message === "TOKEN_ALREADY_USED") {
        return safe("Invalid or expired link.");
      }
      throw error;
    }
    return NextResponse.json({ success: true });
  }
  return safe("Not found", 404);
}
