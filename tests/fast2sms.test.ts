import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildFast2SmsPayload, extractIndianTenDigit } from "../src/lib/sms/fast2sms";

describe("fast2sms payload & phone helpers", () => {
  it("normalizes Indian mobile numbers to 10 digits", () => {
    assert.equal(extractIndianTenDigit("+919876543210"), "9876543210");
    assert.equal(extractIndianTenDigit("919876543210"), "9876543210");
    assert.equal(extractIndianTenDigit("09876543210"), "9876543210");
    assert.equal(extractIndianTenDigit("9876543210"), "9876543210");
    assert.equal(extractIndianTenDigit("+15555550100"), null);
  });

  it("builds Smart OTP payload when otpCode is provided", () => {
    const result = buildFast2SmsPayload({
      indianPhone: "9876543210",
      otpCode: "482910",
      otpRoute: "otp",
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.route, "otp");
      assert.deepEqual(result.payload, {
        route: "otp",
        variables_values: "482910",
        numbers: "9876543210",
      });
    }
  });

  it("builds DLT payload with sender ID, template ID, and sanitized variables", () => {
    const result = buildFast2SmsPayload({
      indianPhone: "9876543210",
      senderId: "klkpro",
      dltTemplateId: "10071689234502",
      dltVariables: ["Rushi", "AC Repair | Home", "500"],
      otpRoute: "dlt",
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.route, "dlt");
      assert.deepEqual(result.payload, {
        route: "dlt",
        sender_id: "KLKPRO",
        message: "10071689234502",
        numbers: "9876543210",
        variables_values: "Rushi|AC Repair   Home|500",
      });
    }
  });

  it("rejects DLT route when template ID is missing", () => {
    const result = buildFast2SmsPayload({
      indianPhone: "9876543210",
      senderId: "KLKPRO",
      otpRoute: "dlt",
    });
    assert.equal(result.ok, false);
  });
});
