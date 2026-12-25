import crypto from "node:crypto";

const ALGORITHM = "aes-128-cbc";
const IV_LENGTH = 16;

/**
 * Derives AuthBridge / TruthScreen's 16-byte AES-128 key from the account API key:
 * lowercase SHA-512 hex digest, first 16 ASCII characters (16 bytes).
 * Verified live against https://www.truthscreen.com/api/v2.2/idocr/tokenEncrypt.
 */
export function deriveAuthBridgeKey(apiKey: string): Buffer {
  const clean = apiKey.trim();
  if (!clean) {
    throw new Error("AuthBridge API key is missing.");
  }
  const hex = crypto.createHash("sha512").update(clean, "utf8").digest("hex");
  return Buffer.from(hex.substring(0, 16), "utf8");
}

/**
 * Encrypts a plaintext string into TruthScreen's `<base64_ciphertext>:<base64_iv>` format.
 */
export function encryptAuthBridgePayload(
  plaintext: string,
  apiKey: string,
  customIv?: Buffer,
): string {
  const key = deriveAuthBridgeKey(apiKey);
  const iv = customIv ?? crypto.randomBytes(IV_LENGTH);
  if (iv.length !== IV_LENGTH) {
    throw new Error("AuthBridge AES-128-CBC IV must be exactly 16 bytes.");
  }
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return `${encrypted.toString("base64")}:${iv.toString("base64")}`;
}

/**
 * Decrypts TruthScreen's `<base64_ciphertext>:<base64_iv>` format back to UTF-8 plaintext.
 */
export function decryptAuthBridgePayload(encryptedPayload: string, apiKey: string): string {
  const trimmed = encryptedPayload.trim();
  const separatorIndex = trimmed.indexOf(":");
  if (separatorIndex === -1 || trimmed.indexOf(":", separatorIndex + 1) !== -1) {
    throw new Error("Invalid AuthBridge encrypted payload format (expected ciphertext:iv).");
  }
  const ctB64 = trimmed.slice(0, separatorIndex);
  const ivB64 = trimmed.slice(separatorIndex + 1);
  if (!ctB64 || !ivB64) {
    throw new Error("Invalid AuthBridge encrypted payload: empty ciphertext or IV.");
  }
  const key = deriveAuthBridgeKey(apiKey);
  const ciphertext = Buffer.from(ctB64, "base64");
  const iv = Buffer.from(ivB64, "base64");
  if (iv.length !== IV_LENGTH) {
    throw new Error("Invalid AuthBridge IV length (expected 16 bytes).");
  }
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

/**
 * Wraps any JSON-serializable payload as `{ requestData: "<ct>:<iv>" }` for TruthScreen APIs.
 */
export function encryptAuthBridgeRequest(
  payload: Record<string, unknown>,
  apiKey: string,
): { requestData: string } {
  return {
    requestData: encryptAuthBridgePayload(JSON.stringify(payload), apiKey),
  };
}

/**
 * Decrypts a TruthScreen `{ responseData: "<ct>:<iv>" }` JSON wrapper into a typed object.
 */
export function decryptAuthBridgeResponse<T = Record<string, unknown>>(
  responseBody: unknown,
  apiKey: string,
): T {
  if (!responseBody || typeof responseBody !== "object") {
    throw new Error("Invalid AuthBridge response body.");
  }
  const raw = (responseBody as { responseData?: unknown }).responseData;
  if (typeof raw !== "string" || !raw.includes(":")) {
    // Some TruthScreen endpoints (like v1.0 DigiLocker / OCR verify) return plain JSON directly
    return responseBody as T;
  }
  const decrypted = decryptAuthBridgePayload(raw, apiKey);
  return JSON.parse(decrypted) as T;
}
