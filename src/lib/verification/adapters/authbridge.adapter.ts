import "server-only";
import crypto from "node:crypto";
import { z } from "zod";
import {
  decryptAuthBridgeResponse,
  encryptAuthBridgePayload,
  encryptAuthBridgeRequest,
} from "../authbridge-crypto";
import type {
  AadhaarVerificationResult,
  AuthBridgeConfig,
  AuthBridgeMode,
  DigiLockerStatusResult,
  DrivingLicenseVerificationResult,
  NormalizedWebhookPayload,
  OcrDocumentType,
  OcrVerificationResult,
  PanVerificationResult,
  VerificationUser,
} from "../types";

const REQUEST_TIMEOUT_MS = 15000;
const MAX_WEBHOOK_AGE_SECONDS = 300;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const DOB_DDMMYYYY_REGEX = /^\d{2}-\d{2}-\d{4}$/;

const OCR_DOCTYPE_MAP: Record<OcrDocumentType, number> = {
  AADHAAR: 1,
  PAN: 3,
  DL: 4,
  PASSPORT: 5,
};

export class AuthBridgeError extends Error {
  readonly code: "DISABLED" | "CONFIG" | "VALIDATION" | "UPSTREAM" | "TIMEOUT";
  readonly httpStatus: 400 | 502 | 503 | 504;

  constructor(
    message: string,
    code: "DISABLED" | "CONFIG" | "VALIDATION" | "UPSTREAM" | "TIMEOUT",
    httpStatus: 400 | 502 | 503 | 504,
  ) {
    super(message);
    this.name = "AuthBridgeError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

const AuthBridgeWebhookSchema = z.object({
  eventId: z.string().min(1),
  eventType: z.string().min(1),
  createdAt: z.string().optional(),
  data: z.object({
    inquiryId: z.string().min(1),
    status: z.string().min(1),
  }),
});

function resolveMode(raw: string | undefined): AuthBridgeMode {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === "production") return "production";
  if (normalized === "sandbox") return "sandbox";
  return "mock";
}

function parseMatchScore(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(0, Math.min(100, Math.round(raw)));
  }
  if (typeof raw === "string") {
    const parsed = parseFloat(raw.replace("%", "").trim());
    if (Number.isFinite(parsed)) {
      return Math.max(0, Math.min(100, Math.round(parsed)));
    }
  }
  return undefined;
}

export class AuthBridgeAdapter {
  private config: AuthBridgeConfig;
  private panDocType: string;
  private dlDocType: number;
  private digiLockerDocType: string;

  constructor(customConfig?: Partial<AuthBridgeConfig>) {
    const isDevelopment = customConfig?.isDevelopment ?? process.env.NODE_ENV !== "production";
    const username =
      customConfig?.username ??
      process.env.AUTHBRIDGE_USERNAME?.trim() ??
      process.env.AUTHBRIDGE_CLIENT_ID?.trim() ??
      "";
    const mode = customConfig?.mode ?? resolveMode(process.env.AUTHBRIDGE_MODE);
    const apiUrl = (
      customConfig?.apiUrl ??
      process.env.AUTHBRIDGE_API_URL?.trim() ??
      "https://www.truthscreen.com"
    ).replace(/\/+$/, "");

    this.config = {
      enabled: customConfig?.enabled ?? process.env.AUTHBRIDGE_ENABLED === "true",
      mode,
      apiUrl,
      username,
      apiKey: customConfig?.apiKey ?? process.env.AUTHBRIDGE_API_KEY?.trim() ?? "",
      clientId: customConfig?.clientId ?? process.env.AUTHBRIDGE_CLIENT_ID?.trim() ?? username,
      webhookSecret:
        customConfig?.webhookSecret ?? process.env.AUTHBRIDGE_WEBHOOK_SECRET?.trim() ?? "",
      isDevelopment,
    };

    this.panDocType = process.env.AUTHBRIDGE_PAN_DOCTYPE?.trim() || "357";
    const parsedDl = Number(process.env.AUTHBRIDGE_DL_DOCTYPE?.trim() || "326");
    this.dlDocType = Number.isInteger(parsedDl) && parsedDl > 0 ? parsedDl : 326;
    this.digiLockerDocType = process.env.AUTHBRIDGE_DIGILOCKER_DOCTYPE?.trim() || "472";
  }

  public getConfig(): AuthBridgeConfig {
    return { ...this.config };
  }

  public isMockMode(): boolean {
    return this.config.enabled && this.config.mode === "mock" && this.config.isDevelopment;
  }

  public isConfigured(): boolean {
    if (!this.config.enabled) return false;
    if (this.isMockMode()) return true;
    if (!this.config.apiKey || !this.config.username || !this.config.apiUrl) return false;
    if (!this.config.isDevelopment && this.config.apiKey.startsWith("test_")) return false;
    return true;
  }

  private assertLiveOrMock(): "live" | "mock" {
    if (!this.config.enabled) {
      throw new AuthBridgeError(
        "AuthBridge verification is currently disabled.",
        "DISABLED",
        503,
      );
    }
    if (this.isMockMode()) return "mock";
    if (this.config.mode === "mock" && !this.config.isDevelopment) {
      throw new AuthBridgeError(
        "AuthBridge mock mode is not allowed in production.",
        "CONFIG",
        503,
      );
    }
    if (!this.config.apiKey || !this.config.username) {
      throw new AuthBridgeError(
        "AuthBridge credentials (username and API key) are not configured.",
        "CONFIG",
        503,
      );
    }
    return "live";
  }

  private async postEncrypted<T>(
    endpointPath: string,
    payload: Record<string, unknown>,
  ): Promise<T> {
    const url = `${this.config.apiUrl}${endpointPath}`;
    const body = encryptAuthBridgeRequest(payload, this.config.apiKey);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          username: this.config.username,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const rawJson = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) {
        let upstreamMsg: string | undefined;
        let upstreamCode: string | number | undefined;
        try {
          const decodedErr = decryptAuthBridgeResponse<{ msg?: unknown; status?: unknown }>(
            rawJson,
            this.config.apiKey,
          );
          if (typeof decodedErr?.msg === "string" && decodedErr.msg.trim()) {
            upstreamMsg = decodedErr.msg.trim();
          }
          if (typeof decodedErr?.status === "string" || typeof decodedErr?.status === "number") {
            upstreamCode = decodedErr.status;
          }
        } catch {
          // Ignore decryption failure on non-encrypted error responses
        }
        console.error("authbridge.http.failed", {
          endpoint: endpointPath,
          status: response.status,
          code: upstreamCode,
          msg: upstreamMsg,
        });
        const detail = upstreamMsg
          ? `${upstreamMsg}${upstreamCode !== undefined ? ` (code ${upstreamCode})` : ""}`
          : `AuthBridge verification service returned an error (${response.status}).`;
        throw new AuthBridgeError(detail, "UPSTREAM", 502);
      }

      return decryptAuthBridgeResponse<T>(rawJson, this.config.apiKey);
    } catch (error) {
      if (error instanceof AuthBridgeError) throw error;
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new AuthBridgeError(
          "AuthBridge verification request timed out. Please try again.",
          "TIMEOUT",
          504,
        );
      }
      console.error("authbridge.request.error", {
        endpoint: endpointPath,
        error: error instanceof Error ? error.message : "Unknown error",
      });
      throw new AuthBridgeError(
        "Unable to reach AuthBridge verification service right now.",
        "UPSTREAM",
        502,
      );
    }
  }

  public maskPan(pan: string): string {
    const clean = pan.trim().toUpperCase();
    if (clean.length !== 10) return "INVALID_PAN";
    return `${clean.slice(0, 5)}****${clean.slice(9)}`;
  }

  public maskAadhaar(aadhaar: string): string {
    const clean = aadhaar.replace(/[\s-]+/g, "").trim();
    if (clean.length === 12) return `XXXX-XXXX-${clean.slice(8)}`;
    if (clean.length >= 4) return `XXXX-XXXX-${clean.slice(-4)}`;
    return "INVALID_AADHAAR";
  }

  public maskDocument(doc: string): string {
    const clean = doc.replace(/\s+/g, "").trim().toUpperCase();
    if (clean.length <= 4) return "****";
    return `${"*".repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
  }

  /**
   * PAN Name Match via TruthScreen (`POST /v1/apicall/nid/pan_name_match`, `docType: "357"`).
   */
  public async verifyPan(
    user: VerificationUser,
    rawPanNumber: string,
  ): Promise<PanVerificationResult> {
    const pan = rawPanNumber.trim().toUpperCase();
    if (!PAN_REGEX.test(pan)) {
      throw new AuthBridgeError(
        "Invalid PAN format. Must be 10 characters (e.g. ABCDE1234F).",
        "VALIDATION",
        400,
      );
    }

    const maskedPan = this.maskPan(pan);
    const fullName = `${user.firstName} ${user.lastName}`.trim();
    const transId = `kp_pan_${user.id}_${Date.now()}`;
    const executionMode = this.assertLiveOrMock();

    if (executionMode === "mock") {
      return {
        inquiryId: `ab_pan_${user.id}_${crypto.randomUUID().slice(0, 8)}`,
        status: "approved",
        maskedPan,
        registeredName: fullName.toUpperCase(),
        nameMatchScore: 98,
        message: "PAN verified (mock mode).",
      };
    }

    const decoded = await this.postEncrypted<{
      status?: number | string;
      msg?: {
        Name?: string;
        STATUS?: string;
        StatusDescription?: string;
        name_match_score?: { score?: string | number; status?: number };
        tsTransID?: string;
      } | string;
      ts_trans_id?: string;
      transID?: string;
    }>("/v1/apicall/nid/pan_name_match", {
      transID: transId,
      docType: this.panDocType,
      Name: fullName,
      panNumber: pan,
      file_name: fullName,
    });

    const msgObj = decoded.msg && typeof decoded.msg === "object" ? decoded.msg : null;
    const apiOk = decoded.status === 1 || decoded.status === "1";
    const panActive =
      typeof msgObj?.STATUS === "string"
        ? msgObj.STATUS.toLowerCase() === "active"
        : apiOk;
    const matchScore = parseMatchScore(msgObj?.name_match_score?.score);
    const isApproved = apiOk && panActive;

    return {
      inquiryId: decoded.ts_trans_id || msgObj?.tsTransID || transId,
      status: isApproved ? "approved" : "failed",
      maskedPan,
      registeredName: msgObj?.Name ?? undefined,
      nameMatchScore: matchScore ?? (isApproved ? 100 : 0),
      message: isApproved
        ? "PAN verified successfully via TruthScreen."
        : (typeof decoded.msg === "string" ? decoded.msg : msgObj?.StatusDescription) ||
          "PAN details could not be verified.",
    };
  }

  /**
   * Direct raw 12-digit Aadhaar DB lookup is NOT offered on TruthScreen v1 —
   * live Aadhaar verification must use eAadhaar DigiLocker (`initiateAadhaarDigiLocker`).
   */
  public async verifyAadhaar(
    user: VerificationUser,
    rawAadhaarNumber: string,
  ): Promise<AadhaarVerificationResult> {
    const clean = rawAadhaarNumber.replace(/[\s-]+/g, "").trim();
    if (!/^\d{12}$/.test(clean)) {
      throw new AuthBridgeError(
        "Invalid Aadhaar number. Must be a 12-digit number.",
        "VALIDATION",
        400,
      );
    }

    const maskedAadhaar = this.maskAadhaar(clean);
    const executionMode = this.assertLiveOrMock();

    if (executionMode === "mock") {
      return {
        inquiryId: `ab_adh_${user.id}_${crypto.randomUUID().slice(0, 8)}`,
        status: "approved",
        maskedAadhaar,
        registeredName: `${user.firstName} ${user.lastName}`.trim().toUpperCase(),
        message: "Aadhaar verified (mock mode).",
      };
    }

    throw new AuthBridgeError(
      "Direct Aadhaar lookup is not supported by TruthScreen. Please use eAadhaar DigiLocker verification instead.",
      "VALIDATION",
      400,
    );
  }

  /**
   * Driving Licence verification via TruthScreen (`POST /api/v2.2/idsearch`, `docType: 326`).
   */
  public async verifyDrivingLicense(
    user: VerificationUser,
    dlNumber: string,
    dobDdMmYyyy: string,
  ): Promise<DrivingLicenseVerificationResult> {
    const cleanDl = dlNumber.trim().toUpperCase();
    const cleanDob = dobDdMmYyyy.trim();
    if (cleanDl.length < 6 || cleanDl.length > 30) {
      throw new AuthBridgeError(
        "Enter a valid driving licence number.",
        "VALIDATION",
        400,
      );
    }
    if (!DOB_DDMMYYYY_REGEX.test(cleanDob)) {
      throw new AuthBridgeError(
        "Date of birth must be in DD-MM-YYYY format.",
        "VALIDATION",
        400,
      );
    }

    const maskedLicense = this.maskDocument(cleanDl);
    const transId = `kp_dl_${user.id}_${Date.now()}`;
    const executionMode = this.assertLiveOrMock();

    if (executionMode === "mock") {
      return {
        inquiryId: `ab_dl_${user.id}_${crypto.randomUUID().slice(0, 8)}`,
        status: "approved",
        maskedLicense,
        registeredName: `${user.firstName} ${user.lastName}`.trim().toUpperCase(),
        message: "Driving licence verified (mock mode).",
      };
    }

    const decoded = await this.postEncrypted<{
      status?: number | string;
      msg?: { Name?: string; "Holder's Name"?: string; "Driving License Number"?: string } | string;
      ts_trans_id?: string;
    }>("/api/v2.2/idsearch", {
      transID: transId,
      docType: this.dlDocType,
      docNumber: cleanDl,
      dob: cleanDob,
    });

    const msgObj = decoded.msg && typeof decoded.msg === "object" ? decoded.msg : null;
    const isApproved = decoded.status === 1 || decoded.status === "1";

    return {
      inquiryId: decoded.ts_trans_id || transId,
      status: isApproved ? "approved" : "failed",
      maskedLicense,
      registeredName: msgObj?.Name ?? msgObj?.["Holder's Name"] ?? undefined,
      message: isApproved
        ? "Driving licence verified successfully."
        : (typeof decoded.msg === "string" ? decoded.msg : undefined) ||
          "Driving licence could not be verified.",
    };
  }

  /**
   * eAadhaar DigiLocker Step 1: Link Generation (`POST /api/v1.0/eaadhaardigilocker/`, `doc_type: "472"`).
   */
  public async initiateAadhaarDigiLocker(
    user: VerificationUser,
    returnUrl: string,
    callbackUrl?: string,
  ): Promise<{ inquiryId: string; status: string; redirectionUrl: string }> {
    const transId = `kp_digi_${user.id}_${Date.now()}`;
    const executionMode = this.assertLiveOrMock();

    if (executionMode === "mock") {
      return {
        inquiryId: `ab_digi_${user.id}_${crypto.randomUUID().slice(0, 8)}`,
        status: "pending",
        redirectionUrl: `/verification?authbridge=simulated&inquiryId=${encodeURIComponent(transId)}`,
      };
    }

    const payload: Record<string, unknown> = {
      trans_id: transId,
      doc_type: this.digiLockerDocType,
      action: "LINK",
      redirect_url: returnUrl,
    };
    if (callbackUrl) {
      payload.callback_url = callbackUrl;
    }

    const decoded = await this.postEncrypted<{
      status?: number | string;
      msg?: string;
      ts_trans_id?: string;
      data?: { url?: string };
    }>("/api/v1.0/eaadhaardigilocker/", payload);

    const hostedUrl = decoded.data?.url;
    if ((decoded.status !== 1 && decoded.status !== "1") || !hostedUrl) {
      throw new AuthBridgeError(
        decoded.msg || "Failed to generate DigiLocker verification link.",
        "UPSTREAM",
        502,
      );
    }

    return {
      inquiryId: decoded.ts_trans_id || transId,
      status: "pending",
      redirectionUrl: hostedUrl,
    };
  }

  /**
   * eAadhaar DigiLocker Step 2: Status & Verified Aadhaar Fetch (`action: "STATUS"`).
   */
  public async fetchAadhaarDigiLockerStatus(
    tsTransId: string,
  ): Promise<DigiLockerStatusResult> {
    const cleanId = tsTransId.trim();
    if (!cleanId) {
      throw new AuthBridgeError("Missing DigiLocker transaction ID.", "VALIDATION", 400);
    }

    const executionMode = this.assertLiveOrMock();
    if (executionMode === "mock") {
      return {
        inquiryId: cleanId,
        status: "approved",
        maskedAadhaar: "XXXX-XXXX-1234",
        message: "DigiLocker Aadhaar verified (mock mode).",
      };
    }

    const decoded = await this.postEncrypted<{
      status?: number | string;
      msg?: string;
      data?: Record<
        string,
        {
          final_status?: string;
          msg?: Array<{
            doc_type?: string;
            data?: {
              name?: string;
              uid?: string;
              aadhaar_number?: string;
              aadhar_number?: string;
            };
          }>;
        }
      >;
    }>("/api/v1.0/eaadhaardigilocker/", {
      ts_trans_id: cleanId,
      doc_type: this.digiLockerDocType,
      action: "STATUS",
    });

    const entry = decoded.data?.[cleanId];
    const finalStatus = entry?.final_status?.toLowerCase() ?? "";
    const aadhaarDoc = entry?.msg?.find((d) => d.doc_type === "ADHAR") ?? entry?.msg?.[0];
    const rawUid =
      aadhaarDoc?.data?.aadhar_number ||
      aadhaarDoc?.data?.aadhaar_number ||
      aadhaarDoc?.data?.uid ||
      "";
    const maskedAadhaar = rawUid ? this.maskAadhaar(rawUid) : undefined;

    if (finalStatus === "completed" || finalStatus === "verified") {
      return {
        inquiryId: cleanId,
        status: "approved",
        maskedAadhaar,
        registeredName: aadhaarDoc?.data?.name ?? undefined,
        message: "Aadhaar verified via DigiLocker.",
      };
    }
    const rawMsg = typeof decoded.msg === "string" ? decoded.msg.trim() : "";
    const isGenericStatusMsg =
      !rawMsg || /^digilocker\s+status\s+api$/i.test(rawMsg);

    if (finalStatus === "failed" || finalStatus === "rejected" || finalStatus === "expired") {
      return {
        inquiryId: cleanId,
        status: "failed",
        message: isGenericStatusMsg
          ? "Verification wasn't completed. Please try again."
          : rawMsg,
      };
    }
    return {
      inquiryId: cleanId,
      status: "pending",
      message: isGenericStatusMsg
        ? "Waiting for DigiLocker verification. Complete OTP in the other tab, then check status again."
        : rawMsg,
    };
  }

  /**
   * Document OCR via TruthScreen (`POST /api/v2.2/idocr/token` → local AES encrypt → `/api/v2.2/idocr/verify`).
   */
  public async verifyDocumentOcr(input: {
    user: VerificationUser;
    documentType: OcrDocumentType;
    frontImage: Uint8Array;
    frontFileName: string;
    frontMimeType: string;
    backImage?: Uint8Array;
    backFileName?: string;
    backMimeType?: string;
  }): Promise<OcrVerificationResult> {
    const transId = `kp_ocr_${input.user.id}_${Date.now()}`;
    const executionMode = this.assertLiveOrMock();

    if (executionMode === "mock") {
      return {
        inquiryId: `ab_ocr_${input.user.id}_${crypto.randomUUID().slice(0, 8)}`,
        documentType: input.documentType,
        status: "approved",
        maskedDocument: "****1234",
        extractedName: `${input.user.firstName} ${input.user.lastName}`.trim().toUpperCase(),
        message: `${input.documentType} OCR completed (mock mode).`,
      };
    }

    // Step 1: Generate secretToken & tsTransID
    const tokenForm = new FormData();
    tokenForm.append("transID", transId);
    tokenForm.append("docType", String(OCR_DOCTYPE_MAP[input.documentType]));

    const tokenRes = await fetch(`${this.config.apiUrl}/api/v2.2/idocr/token`, {
      method: "POST",
      headers: { username: this.config.username },
      body: tokenForm,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const tokenJson = (await tokenRes.json().catch(() => null)) as {
      status?: number;
      msg?: { secretToken?: string; tsTransID?: string } | string;
    } | null;

    const secretToken =
      tokenJson?.msg && typeof tokenJson.msg === "object" ? tokenJson.msg.secretToken : undefined;
    const tsTransId =
      tokenJson?.msg && typeof tokenJson.msg === "object" ? tokenJson.msg.tsTransID : undefined;

    if (!tokenRes.ok || !secretToken || !tsTransId) {
      throw new AuthBridgeError(
        "Unable to initiate document OCR session with TruthScreen.",
        "UPSTREAM",
        502,
      );
    }

    // Step 2: Encrypt secretToken locally using verified TruthScreen AES-128-CBC spec
    const encryptedToken = encryptAuthBridgePayload(secretToken, this.config.apiKey);

    // Step 3: Upload image(s) for OCR extraction
    const verifyForm = new FormData();
    verifyForm.append("tsTransID", tsTransId);
    verifyForm.append("secretToken", encryptedToken);
    verifyForm.append(
      "front_image",
      new Blob([Buffer.from(input.frontImage)], { type: input.frontMimeType }),
      input.frontFileName,
    );
    if (input.backImage && input.backFileName && input.backMimeType) {
      verifyForm.append(
        "back_image",
        new Blob([Buffer.from(input.backImage)], { type: input.backMimeType }),
        input.backFileName,
      );
    }

    const verifyRes = await fetch(`${this.config.apiUrl}/api/v2.2/idocr/verify`, {
      method: "POST",
      headers: { username: this.config.username },
      body: verifyForm,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const verifyJson = (await verifyRes.json().catch(() => null)) as {
      status?: number | string;
      msg?: { doc_id?: string; name?: string; dob?: string } | string;
    } | null;

    if (!verifyRes.ok || !verifyJson) {
      throw new AuthBridgeError(
        `AuthBridge OCR verification failed (${verifyRes.status}).`,
        "UPSTREAM",
        502,
      );
    }

    const msgObj = verifyJson.msg && typeof verifyJson.msg === "object" ? verifyJson.msg : null;
    const isApproved = verifyJson.status === 1 || verifyJson.status === "1";
    const maskedDocument = msgObj?.doc_id ? this.maskDocument(msgObj.doc_id) : undefined;

    return {
      inquiryId: tsTransId,
      documentType: input.documentType,
      status: isApproved ? "approved" : "failed",
      maskedDocument,
      extractedName: msgObj?.name ?? undefined,
      dob: msgObj?.dob ?? undefined,
      message: isApproved
        ? `${input.documentType} OCR verified successfully.`
        : (typeof verifyJson.msg === "string" ? verifyJson.msg : undefined) ||
          "Could not extract details from the uploaded document.",
    };
  }

  public verifyWebhookSignature(rawBody: string, signatureHeader: string | null): boolean {
    if (!this.config.enabled) return false;

    // 1. Standard HMAC signature verification when AUTHBRIDGE_WEBHOOK_SECRET is configured
    if (this.config.webhookSecret && signatureHeader) {
      const timestampMatch = signatureHeader.match(/(?:^|[ ,])t=([^, ]+)/);
      const timestampStr = timestampMatch?.[1];
      if (!timestampStr) return false;

      const timestampNum = Number(timestampStr);
      if (!Number.isFinite(timestampNum)) return false;

      const nowSeconds = Math.floor(Date.now() / 1000);
      if (Math.abs(nowSeconds - timestampNum) > MAX_WEBHOOK_AGE_SECONDS) {
        return false;
      }

      const expectedHex = crypto
        .createHmac("sha256", this.config.webhookSecret)
        .update(`${timestampStr}.${rawBody}`)
        .digest("hex");

      const expectedBuffer = Buffer.from(expectedHex, "utf8");
      const signatures = [...signatureHeader.matchAll(/v1=([0-9a-f]+)/g)]
        .map((match) => match[1])
        .filter((sig): sig is string => Boolean(sig));

      if (signatures.length === 0) return false;

      return signatures.some((sig) => {
        const candidateBuffer = Buffer.from(sig, "utf8");
        if (candidateBuffer.length !== expectedBuffer.length) return false;
        return crypto.timingSafeEqual(expectedBuffer, candidateBuffer);
      });
    }

    // 2. TruthScreen encrypted callback payloads: authenticity is proven by successful
    // AES-128-CBC decryption with the account's API key (parseWebhookPayload).
    if (this.config.apiKey) {
      try {
        const rawJson = JSON.parse(rawBody) as { responseData?: unknown };
        if (typeof rawJson?.responseData === "string" && rawJson.responseData.includes(":")) {
          decryptAuthBridgeResponse(rawJson, this.config.apiKey);
          return true;
        }
      } catch {
        return false;
      }
    }

    return false;
  }

  public parseWebhookPayload(rawBody: string): NormalizedWebhookPayload | null {
    try {
      const rawJson = JSON.parse(rawBody) as Record<string, unknown>;

      // TruthScreen encrypted `{ responseData: "<ct>:<iv>" }` callback format
      if (typeof rawJson.responseData === "string" && rawJson.responseData.includes(":")) {
        const decoded = decryptAuthBridgeResponse<{
          ts_trans_id?: string;
          trans_id?: string;
          transID?: string;
          final_status?: string;
          status?: number | string;
          event?: string;
          msg?: string;
        }>(rawJson, this.config.apiKey);

        const inquiryId = decoded.ts_trans_id || decoded.trans_id || decoded.transID;
        if (!inquiryId) return null;

        const rawStatus = String(decoded.final_status ?? decoded.status ?? "pending").toLowerCase();
        const normalizedStatus =
          rawStatus === "completed" || rawStatus === "verified" || rawStatus === "1"
            ? "approved"
            : rawStatus === "failed" || rawStatus === "rejected" || rawStatus === "expired"
              ? "failed"
              : "pending";

        const eventId = crypto
          .createHash("sha256")
          .update(`authbridge:${inquiryId}:${normalizedStatus}:${decoded.msg ?? ""}`)
          .digest("hex")
          .slice(0, 32);

        return {
          eventId: `ab_cb_${eventId}`,
          eventName: decoded.event || `authbridge.${normalizedStatus}`,
          createdAt: new Date(),
          inquiryId,
          status: normalizedStatus,
        };
      }

      // Standard structured webhook format
      const parsed = AuthBridgeWebhookSchema.safeParse(rawJson);
      if (!parsed.success) {
        return null;
      }

      const createdAt = parsed.data.createdAt ? new Date(parsed.data.createdAt) : null;

      return {
        eventId: parsed.data.eventId,
        eventName: parsed.data.eventType,
        createdAt: createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt : null,
        inquiryId: parsed.data.data.inquiryId,
        status: parsed.data.data.status.toLowerCase(),
      };
    } catch {
      return null;
    }
  }
}

export const authBridgeAdapter = new AuthBridgeAdapter();
