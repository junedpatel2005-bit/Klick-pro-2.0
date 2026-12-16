import "server-only";
import twilio from "twilio";
import { SmsSendResult } from "./types";

type Fast2SmsRoute = "q" | "otp" | "dlt_manual" | "dlt";

const DEFAULT_FAST2SMS_API_URL = "https://www.fast2sms.com/dev/bulkV2";
const FAST2SMS_TIMEOUT_MS = 10_000;

function getTwilioClient() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (accountSid && authToken && accountSid.startsWith("AC")) {
    return twilio(accountSid, authToken);
  }
  return null;
}

/**
 * Normalizes phone numbers to standard E.164 format.
 * If 10 digits are provided without international prefix, assumes +91 (India).
 */
export function normalizePhoneNumber(phone: string): string {
  const cleaned = phone.replace(/[^0-9+]/g, "").trim();
  if (!cleaned) return "";

  if (cleaned.startsWith("+")) {
    return cleaned;
  }

  // 10 digits Indian mobile number (e.g. 9876543210)
  if (cleaned.length === 10) {
    return `+91${cleaned}`;
  }

  // 12 digits starting with 91
  if (cleaned.length === 12 && cleaned.startsWith("91")) {
    return `+${cleaned}`;
  }

  return `+${cleaned}`;
}

/**
 * Generates normalized candidate phone formats for database lookups so accounts
 * stored as 10-digit, 91-prefixed, or E.164 (+91...) match consistently.
 */
export function phoneLookupCandidates(phone: string): string[] {
  const trimmed = phone.trim();
  const e164 = normalizePhoneNumber(trimmed);
  const candidates = new Set<string>();

  if (trimmed) candidates.add(trimmed);
  if (e164) candidates.add(e164);

  const tenDigit = toFast2SmsNumber(e164 || trimmed);
  if (tenDigit) {
    candidates.add(tenDigit);
    candidates.add(`+91${tenDigit}`);
    candidates.add(`91${tenDigit}`);
    candidates.add(`+91 ${tenDigit}`);
  }

  return Array.from(candidates);
}

/**
 * Converts a phone string to a 10-digit Indian mobile number required by Fast2SMS.
 */
export function toFast2SmsNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return digits;
  }
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]\d{9}$/.test(digits.slice(1))) {
    return digits.slice(1);
  }
  return null;
}

export function resolveSmsProvider(): "fast2sms" | "twilio" | "simulated" {
  const explicit = process.env.SMS_PROVIDER?.trim().toLowerCase();
  if (explicit === "fast2sms" || explicit === "twilio" || explicit === "simulated") {
    return explicit;
  }

  if (process.env.FAST2SMS_API_KEY?.trim()) {
    return "fast2sms";
  }

  const hasTwilioSender = Boolean(
    process.env.TWILIO_PHONE_NUMBER?.trim() || process.env.TWILIO_MESSAGING_SERVICE_SID?.trim(),
  );
  if (getTwilioClient() && hasTwilioSender) {
    return "twilio";
  }

  return "simulated";
}

export interface SendRawSmsParams {
  to: string;
  body: string;
  senderId?: string;
  dltTemplateId?: string;
  templateKey?: string;
  otpCode?: string;
  orderedVariables?: string[];
}

function resolveFast2SmsRoute(templateKey?: string): Fast2SmsRoute {
  const validRoutes = new Set<Fast2SmsRoute>(["q", "otp", "dlt_manual", "dlt"]);
  const otpRoute = process.env.FAST2SMS_OTP_ROUTE?.trim().toLowerCase() as
    | Fast2SmsRoute
    | undefined;
  if (templateKey === "auth_phone_otp" && otpRoute && validRoutes.has(otpRoute)) {
    return otpRoute;
  }

  const configured = process.env.FAST2SMS_ROUTE?.trim().toLowerCase() as Fast2SmsRoute | undefined;
  if (configured && validRoutes.has(configured)) {
    return configured;
  }

  return "q";
}

function buildFast2SmsPayload(
  params: SendRawSmsParams,
  tenDigitNumber: string,
  route: Fast2SmsRoute,
): Record<string, string | number> {
  const senderId = params.senderId || process.env.FAST2SMS_SENDER_ID?.trim() || "KLKPRO";
  const entityId = process.env.FAST2SMS_ENTITY_ID?.trim();

  if (route === "otp") {
    const otpValue = (params.otpCode ?? params.body.match(/\b(\d{4,6})\b/)?.[1] ?? "").trim();
    if (/^\d+$/.test(otpValue)) {
      return {
        route: "otp",
        variables_values: otpValue,
        numbers: tenDigitNumber,
        flash: 0,
      };
    }
    // Fall back to Quick route if no numeric OTP token is available
    return {
      route: "q",
      message: params.body,
      numbers: tenDigitNumber,
      flash: 0,
    };
  }

  if (route === "dlt_manual") {
    const payload: Record<string, string | number> = {
      route: "dlt_manual",
      sender_id: senderId,
      message: params.body,
      numbers: tenDigitNumber,
    };
    if (params.dltTemplateId) {
      payload.template_id = params.dltTemplateId;
    }
    if (entityId) {
      payload.entity_id = entityId;
    }
    return payload;
  }

  if (route === "dlt") {
    return {
      route: "dlt",
      sender_id: senderId,
      message: params.dltTemplateId || params.body,
      variables_values: (params.orderedVariables ?? []).join("|"),
      numbers: tenDigitNumber,
    };
  }

  return {
    route: "q",
    message: params.body,
    numbers: tenDigitNumber,
    flash: 0,
  };
}

async function sendViaFast2Sms(
  params: SendRawSmsParams,
  formattedPhone: string,
): Promise<SmsSendResult> {
  const apiKey = process.env.FAST2SMS_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      error: "Fast2SMS API key is not configured.",
      provider: "fast2sms",
    };
  }

  const tenDigitNumber = toFast2SmsNumber(formattedPhone);
  if (!tenDigitNumber) {
    return {
      ok: false,
      error: "Fast2SMS requires a valid 10-digit Indian mobile number.",
      provider: "fast2sms",
    };
  }

  const route = resolveFast2SmsRoute(params.templateKey);
  const payload = buildFast2SmsPayload(params, tenDigitNumber, route);
  const apiUrl = process.env.FAST2SMS_API_URL?.trim() || DEFAULT_FAST2SMS_API_URL;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FAST2SMS_TIMEOUT_MS);

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        authorization: apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => null)) as {
      return?: boolean;
      request_id?: string;
      message?: string | string[];
      errors_keys?: string[];
      status_code?: number;
    } | null;

    if (response.ok && data?.return === true) {
      return {
        ok: true,
        messageId: data.request_id || `f2s_${Date.now()}`,
        provider: "fast2sms",
        details: data,
      };
    }

    const apiMsg = Array.isArray(data?.message)
      ? data.message.join("; ")
      : data?.message ||
        (Array.isArray(data?.errors_keys) && data.errors_keys.length > 0
          ? `Fast2SMS error (${data.errors_keys.join(", ")})`
          : `Fast2SMS HTTP ${response.status}`);

    console.warn(
      `[SMS:Fast2SMS Error] Failed to send SMS to ${tenDigitNumber} (route=${route}): ${apiMsg}`,
    );

    if (process.env.NODE_ENV !== "production" && process.env.SMS_DEV_FALLBACK === "true") {
      console.log(
        `[SMS:DEV FALLBACK] Destination: ${formattedPhone} | Header: ${params.senderId || "KLKPRO"} | DLT: ${params.dltTemplateId || "N/A"}\nBody: ${params.body}`,
      );
      return {
        ok: true,
        messageId: `sim_dev_${Date.now()}`,
        provider: "simulated",
        details: { fast2smsError: apiMsg },
      };
    }

    return {
      ok: false,
      error: apiMsg,
      provider: "fast2sms",
      details: data,
    };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn(`[SMS:Fast2SMS Error] Network/timeout failure for ${tenDigitNumber}: ${errMsg}`);
    return {
      ok: false,
      error: errMsg,
      provider: "fast2sms",
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Sends a single SMS message via Fast2SMS, legacy Twilio, or development fallback.
 */
export async function sendRawSms(params: SendRawSmsParams): Promise<SmsSendResult> {
  const { to, body, senderId, dltTemplateId } = params;
  const formattedPhone = normalizePhoneNumber(to);
  if (!formattedPhone || formattedPhone.length < 8) {
    return { ok: false, error: "Invalid recipient phone number." };
  }

  const provider = resolveSmsProvider();

  if (provider === "fast2sms") {
    return sendViaFast2Sms(params, formattedPhone);
  }

  // Dormant legacy Twilio branch (only used when SMS_PROVIDER="twilio")
  if (provider === "twilio") {
    const client = getTwilioClient();
    const fromNumber = process.env.TWILIO_PHONE_NUMBER?.trim();
    const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim();

    if (client && (fromNumber || messagingServiceSid)) {
      try {
        const messageParams: {
          to: string;
          body: string;
          from?: string;
          messagingServiceSid?: string;
        } = {
          to: formattedPhone,
          body,
        };

        if (messagingServiceSid) {
          messageParams.messagingServiceSid = messagingServiceSid;
        } else if (fromNumber) {
          messageParams.from = fromNumber;
        }

        const res = await client.messages.create(messageParams);

        return {
          ok: true,
          messageId: res.sid,
          provider: "twilio",
        };
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        console.warn(`[SMS:Twilio Error] Failed to send SMS to ${formattedPhone}: ${errMsg}`);

        if (process.env.NODE_ENV !== "production") {
          console.log(
            `[SMS:DEV FALLBACK] Destination: ${formattedPhone} | Header: ${senderId || "KLKPRO"} | DLT: ${dltTemplateId || "N/A"}\nBody: ${body}`,
          );
          return {
            ok: true,
            messageId: `sim_dev_${Date.now()}`,
            provider: "simulated",
            details: { twilioError: errMsg },
          };
        }

        return {
          ok: false,
          error: errMsg,
          provider: "twilio",
        };
      }
    }
  }

  // Simulated provider (Development mode / Test mode)
  console.log(
    `[SMS:SIMULATED] To: ${formattedPhone} | SenderId: ${senderId || "KLKPRO"} | DLT: ${dltTemplateId || "N/A"}\nContent: "${body}"`,
  );

  return {
    ok: true,
    messageId: `sim_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
    provider: "simulated",
  };
}
