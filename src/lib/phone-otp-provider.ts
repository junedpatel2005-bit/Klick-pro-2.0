import "server-only";
import { createHash, randomInt } from "crypto";
import twilio from "twilio";
import { db } from "@/lib/db";
import { Prisma } from "@generated/prisma/client";
import { sendSms } from "@/lib/sms/engine";
import { normalizePhoneNumber } from "@/lib/sms/sender";

export type PhoneOtpResult =
  | { ok: true }
  | { ok: false; error: string; status: number };
export type AccountRole = "CLIENT" | "PROFESSIONAL";

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function providerName() {
  return (process.env.PHONE_OTP_PROVIDER ?? "development").trim().toLowerCase();
}

function normalisePhone(phone: string) {
  return normalizePhoneNumber(phone) || phone.trim();
}

function hashCode(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

function developmentCode() {
  if (process.env.NODE_ENV === "production" || providerName() !== "development") {
    return null;
  }

  const configuredCode = process.env.DEV_PHONE_OTP?.trim();
  if (configuredCode) return configuredCode;

  return "2412";
}

function randomCode() {
  return randomInt(100000, 1000000).toString();
}

function isTwilioVerifyConfigured() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_VERIFY_SERVICE_SID,
  );
}

function twilioClient() {
  return twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
}

async function invalidatePriorCodes(phone: string, role: AccountRole) {
  await db.otpCode.updateMany({
    where: { phone, role, consumedAt: null },
    data: { consumedAt: new Date() },
  });
}

async function createCode(phone: string, role: AccountRole, code: string, initialAttempts = 0) {
  await db.otpCode.create({
    data: {
      phone,
      codeHash: hashCode(code),
      role,
      attempts: initialAttempts,
      expiresAt: new Date(Date.now() + OTP_EXPIRY_MS),
    },
  });
}

/**
 * Starts an OTP challenge without exposing provider credentials or the code.
 * Development mode stores a hashed code locally. Twilio mode delegates
 * generation, delivery, expiry, and send/attempt limiting to Twilio Verify,
 * whose predefined message template also works on trial accounts (unlike
 * the raw Messages API, which trial accounts can no longer use for
 * free-text bodies).
 */
export async function requestPhoneOtp(phone: string, role: AccountRole): Promise<PhoneOtpResult> {
  const normalised = normalisePhone(phone);
  if (!normalised) return { ok: false, status: 400, error: "Enter a valid phone number." };

  // Query prior active unexpired code for this phone and role to preserve attempt count across resends
  const priorActive = await db.otpCode.findFirst({
    where: {
      phone: normalised,
      role,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: { attempts: true },
  });

  const carryOverAttempts = priorActive ? priorActive.attempts : 0;
  if (carryOverAttempts >= MAX_ATTEMPTS) {
    return {
      ok: false,
      status: 429,
      error: "Too many verification attempts. Please wait before requesting a new code.",
    };
  }

  const code = developmentCode() ?? randomCode();
  await invalidatePriorCodes(normalised, role);
  await createCode(normalised, role, code, carryOverAttempts);

  // 1. In Twilio mode with Verify configured, delegate OTP delivery directly to Twilio Verify first
  // (works natively on Twilio trial accounts without needing an owned Messages API sender number).
  if (providerName() === "twilio" && isTwilioVerifyConfigured()) {
    try {
      await twilioClient()
        .verify.v2.services(process.env.TWILIO_VERIFY_SERVICE_SID!)
        .verifications.create({ to: normalised, channel: "sms" });
      return { ok: true };
    } catch (error: unknown) {
      console.error("[phone-otp:twilio-verify] send failed", error);
      const twilioErr = error as { code?: number; status?: number; message?: string };
      const isTrialRestriction =
        twilioErr?.code === 21608 || twilioErr?.code === 20003 || twilioErr?.status === 403;
      const isDevOrPreview = process.env.NODE_ENV !== "production";

      // Fall back to Messages API if an owned sender is configured
      const templateFallback = await sendSms({
        to: normalised,
        templateKey: "auth_phone_otp",
        variables: { otp_code: code, user_name: "there" },
      });
      if (templateFallback.ok && templateFallback.provider === "twilio") {
        return { ok: true };
      }

      if (isDevOrPreview) {
        console.warn(
          `[phone-otp] Twilio Verify failed for ${normalised} (${twilioErr?.message ?? "Error"}). Local dev fallback code: ${code}`,
        );
        return { ok: true };
      }

      return {
        ok: false,
        status: 503,
        error: isTrialRestriction
          ? "This phone number cannot receive SMS on our Twilio trial account. Please add it as a verified recipient or contact support."
          : "Unable to send the verification code. Please try again.",
      };
    }
  }

  // 2. Otherwise use the Klick-Pro SMS Template Engine (Fast2SMS, Twilio Messages, or simulated dev delivery)
  const templateResult = await sendSms({
    to: normalised,
    templateKey: "auth_phone_otp",
    variables: {
      otp_code: code,
      user_name: "there",
    },
    otpCode: code,
  });

  if (
    process.env.NODE_ENV !== "production" &&
    templateResult.provider !== "twilio" &&
    templateResult.provider !== "fast2sms"
  ) {
    console.log(`[phone-otp] local code for ${normalised} (${role}): ${code}`);
  }

  if (
    (providerName() === "twilio" || providerName() === "fast2sms") &&
    !templateResult.ok
  ) {
    return {
      ok: false,
      status: 503,
      error: "Unable to send the verification code. Please try again.",
    };
  }

  return { ok: true };
}

/** Verifies an OTP without exposing provider configuration to the client. */
export async function verifyPhoneOtp(
  phone: string,
  code: string,
  role: AccountRole,
): Promise<PhoneOtpResult> {
  const normalised = normalisePhone(phone);
  const trimmedCode = code.trim();
  if (!normalised || !trimmedCode) {
    return { ok: false, status: 400, error: "Enter the verification code." };
  }

  // Allow DEV_PHONE_OTP / 2412 shortcut strictly outside production and non-Twilio modes
  const devCode = developmentCode();
  if (devCode && trimmedCode === devCode) {
    await db.otpCode.updateMany({
      where: { phone: normalised, role, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    return { ok: true };
  }

  if (trimmedCode.length !== 4 && trimmedCode.length !== 6) {
    return { ok: false, status: 400, error: "Enter the 4-digit or 6-digit verification code." };
  }

  // 1. Check local database for the OTP generated and sent by Klick-Pro SMS template
  const record = await db.otpCode.findFirst({
    where: {
      phone: normalised,
      role,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (record) {
    if (record.attempts >= MAX_ATTEMPTS) {
      return {
        ok: false,
        status: 429,
        error: "Too many verification attempts. Please request a new code.",
      };
    }

    const isCorrectCode = record.codeHash === hashCode(trimmedCode);
    const result = await db.$executeRaw(
      Prisma.sql`
        UPDATE otp_codes
        SET attempts = attempts + 1,
            consumed_at = CASE WHEN ${isCorrectCode} THEN NOW() ELSE consumed_at END
        WHERE id = ${record.id}
          AND consumed_at IS NULL
          AND (expires_at > NOW() OR expires_at > (NOW() AT TIME ZONE 'UTC'))
          AND attempts < ${MAX_ATTEMPTS}
      `,
    );
    if (result === 1 && isCorrectCode) {
      return { ok: true };
    }
  }

  // 2. If legacy Twilio Verify mode is active, verify against Twilio Verify service
  if (providerName() === "twilio" && isTwilioVerifyConfigured()) {
    try {
      const check = await twilioClient()
        .verify.v2.services(process.env.TWILIO_VERIFY_SERVICE_SID!)
        .verificationChecks.create({ to: normalised, code: trimmedCode });
      if (check.status === "approved") {
        await db.otpCode.updateMany({
          where: { phone: normalised, role, consumedAt: null },
          data: { consumedAt: new Date() },
        });
        return { ok: true };
      }
    } catch (error) {
      const twilioError = error as { status?: number };
      if (twilioError.status === 404) {
        return {
          ok: false,
          status: 400,
          error: "The verification code is invalid or has expired.",
        };
      }
      console.error("[phone-otp:twilio-verify] check failed", error);
    }
  }

  return { ok: false, status: 400, error: "Invalid verification code." };
}
