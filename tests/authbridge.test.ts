import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import {
  decryptAuthBridgePayload,
  decryptAuthBridgeResponse,
  deriveAuthBridgeKey,
  encryptAuthBridgePayload,
  encryptAuthBridgeRequest,
} from "../src/lib/verification/authbridge-crypto";

describe("authbridge-crypto (TruthScreen AES-128-CBC)", () => {
  const sampleKey = "UnitTestKey@2026";

  it("derives a 16-byte key from lowercase SHA-512 hex prefix", () => {
    const derived = deriveAuthBridgeKey(sampleKey);
    const expectedHexPrefix = crypto
      .createHash("sha512")
      .update(sampleKey, "utf8")
      .digest("hex")
      .substring(0, 16);

    assert.equal(derived.length, 16);
    assert.equal(derived.toString("utf8"), expectedHexPrefix);
  });

  it("round-trips plaintext in <base64_ciphertext>:<base64_iv> format", () => {
    const fixedIv = Buffer.from("0123456789abcdef", "utf8");
    const encrypted = encryptAuthBridgePayload("085eafe8", sampleKey, fixedIv);
    const parts = encrypted.split(":");

    assert.equal(parts.length, 2);
    assert.equal(Buffer.from(parts[1]!, "base64").length, 16);
    assert.equal(decryptAuthBridgePayload(encrypted, sampleKey), "085eafe8");
  });

  it("encrypts JSON requestData wrapper and decrypts responseData wrapper", () => {
    const payload = {
      transID: "kp_pan_1_123",
      docType: "357",
      Name: "Rushi Shah",
      panNumber: "ABCDE1234F",
      file_name: "Rushi Shah",
    };

    const req = encryptAuthBridgeRequest(payload, sampleKey);
    assert.equal(typeof req.requestData, "string");
    assert.equal(req.requestData.includes(":"), true);

    const fakeResponse = { responseData: req.requestData };
    const decoded = decryptAuthBridgeResponse<typeof payload>(fakeResponse, sampleKey);
    assert.deepEqual(decoded, payload);
  });

  it("passes through plain JSON responses without responseData wrapper", () => {
    const plain = { status: 1, msg: "DigiLocker link generate successfully." };
    assert.deepEqual(decryptAuthBridgeResponse(plain, sampleKey), plain);
  });

  it("rejects tampered key or malformed payload format", () => {
    const encrypted = encryptAuthBridgePayload("secret-token", sampleKey);
    assert.throws(() => decryptAuthBridgePayload(encrypted, "WrongKey@9999"));
    assert.throws(() => decryptAuthBridgePayload("not-valid-no-colon", sampleKey));
    assert.throws(() => decryptAuthBridgePayload("a:b:c", sampleKey));
    assert.throws(() => deriveAuthBridgeKey(""));
  });
});
