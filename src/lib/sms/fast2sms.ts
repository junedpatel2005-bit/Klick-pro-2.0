export const FAST2SMS_ENDPOINT = "https://www.fast2sms.com/dev/bulkV2";

export type Fast2SmsPayloadResult =
  | { ok: true; payload: Record<string, string>; route: "otp" | "dlt" }
  | { ok: false; error: string };

/**
 * Extracts a valid 10-digit Indian mobile number (starting with 6-9)
 * from 10-digit, 0-prefixed, 91-prefixed, or +91 E.164 input.
 */
export function extractIndianTenDigit(phone: string): string | null {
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
 * Builds the request payload for Fast2SMS bulkV2 API.
 * - Smart OTP route (`route: "otp"`) sends only the numeric OTP value.
 * - DLT route (`route: "dlt"`) sends approved sender ID, DLT Template ID,
 *   and pipe-separated template variables.
 */
export function buildFast2SmsPayload(params: {
  indianPhone: string;
  senderId?: string;
  dltTemplateId?: string;
  dltVariables?: string[];
  otpCode?: string;
  otpRoute?: string;
}): Fast2SmsPayloadResult {
  const defaultRoute = (params.otpRoute ?? process.env.FAST2SMS_OTP_ROUTE ?? "otp")
    .trim()
    .toLowerCase();
  const useOtpRoute = Boolean(params.otpCode && defaultRoute !== "dlt");

  if (useOtpRoute && params.otpCode) {
    return {
      ok: true,
      route: "otp",
      payload: {
        route: "otp",
        variables_values: params.otpCode.trim(),
        numbers: params.indianPhone,
      },
    };
  }

  const resolvedSender = (
    params.senderId ||
    process.env.FAST2SMS_SENDER_ID ||
    "KLKPRO"
  )
    .trim()
    .toUpperCase();
  const templateId = params.dltTemplateId?.trim() || "";
  if (!templateId) {
    return {
      ok: false,
      error: "Missing approved Fast2SMS DLT Template ID for this SMS template.",
    };
  }

  const payload: Record<string, string> = {
    route: "dlt",
    sender_id: resolvedSender,
    message: templateId,
    numbers: params.indianPhone,
  };
  if (params.dltVariables && params.dltVariables.length > 0) {
    payload.variables_values = params.dltVariables
      .map((value) => String(value ?? "").replace(/\|/g, " ").trim())
      .join("|");
  }

  return { ok: true, route: "dlt", payload };
}
