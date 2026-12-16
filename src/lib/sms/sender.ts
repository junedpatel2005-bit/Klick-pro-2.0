import "server-only";
import twilio from "twilio";
import { SmsSendResult } from "./types";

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

function extractIndianTenDigit(phone: string): string | null {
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

  const tenDigit = extractIndianTenDigit(e164 || trimmed);
  if (tenDigit) {
    candidates.add(tenDigit);
    candidates.add(`+91${tenDigit}`);
    candidates.add(`91${tenDigit}`);
    candidates.add(`+91 ${tenDigit}`);
  }

  return Array.from(candidates);
}

export function resolveSmsProvider(): "twilio" | "simulated" {
  const explicit = process.env.SMS_PROVIDER?.trim().toLowerCase();
  if (explicit === "twilio" || explicit === "simulated") {
    return explicit;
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
}

/**
 * Sends a single SMS message via Twilio or development fallback.
 */
export async function sendRawSms({
  to,
  body,
  senderId,
  dltTemplateId,
}: SendRawSmsParams): Promise<SmsSendResult> {
  const formattedPhone = normalizePhoneNumber(to);
  if (!formattedPhone || formattedPhone.length < 8) {
    return { ok: false, error: "Invalid recipient phone number." };
  }

  const provider = resolveSmsProvider();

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
