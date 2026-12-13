import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/admin-auth";
import { getPlatformSettings, setPlatformSetting } from "@/lib/platform-settings";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return auth.response;

  const settings = await getPlatformSettings();
  return NextResponse.json({ settings });
}

const updateSchema = z.object({
  settings: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});

function validateSettingEntry(key: string, rawValue: string): { ok: true; value: string } | { ok: false; error: string } {
  const val = rawValue.trim();
  switch (key) {
    case "commission_enabled":
    case "auto_withdrawal_enabled":
    case "autopay_enabled":
    case "allow_negative_balance": {
      const lower = val.toLowerCase();
      if (lower === "true" || lower === "false") {
        return { ok: true, value: lower };
      }
      return { ok: false, error: `${key} must be "true" or "false".` };
    }
    case "commission_rate": {
      const num = Number(val);
      if (!val || !Number.isFinite(num) || num < 0 || num > 100) {
        return { ok: false, error: "Commission rate must be a number between 0 and 100." };
      }
      return { ok: true, value: String(num) };
    }
    case "min_withdrawal_amount": {
      const num = Number(val);
      if (!val || !Number.isFinite(num) || !Number.isInteger(num) || num < 0 || num > 1_000_000) {
        return { ok: false, error: "Minimum withdrawal amount must be a whole number of 0 or more (up to 10,00,000)." };
      }
      return { ok: true, value: String(num) };
    }
    case "dispute_limit":
    case "max_dispute_rounds": {
      const num = Number(val);
      if (!val || !Number.isInteger(num) || num < 1 || num > 20) {
        return { ok: false, error: `${key} must be a whole number between 1 and 20.` };
      }
      return { ok: true, value: String(num) };
    }
    case "auto_resolve_days": {
      const num = Number(val);
      if (!val || !Number.isInteger(num) || num < 1 || num > 60) {
        return { ok: false, error: "Auto-escalation window must be a whole number between 1 and 60 days." };
      }
      return { ok: true, value: String(num) };
    }
    case "treasury_admin_user_id": {
      if (val === "") return { ok: true, value: "" };
      const num = Number(val);
      if (!Number.isInteger(num) || num < 1) {
        return { ok: false, error: "Treasury admin user ID must be a positive integer or empty." };
      }
      return { ok: true, value: String(num) };
    }
    default:
      return { ok: false, error: `Unknown platform setting key: ${key}.` };
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings payload." }, { status: 400 });
  }

  const validatedEntries: Array<[string, string]> = [];
  for (const [key, rawValue] of Object.entries(parsed.data.settings)) {
    const check = validateSettingEntry(key, String(rawValue));
    if (!check.ok) {
      return NextResponse.json({ error: check.error, field: key }, { status: 400 });
    }
    validatedEntries.push([key, check.value]);
  }

  try {
    for (const [key, value] of validatedEntries) {
      await setPlatformSetting(key, value);
    }

    const updated = await getPlatformSettings();
    return NextResponse.json({ ok: true, settings: updated });
  } catch (error) {
    console.error("admin.settings.update.failed", error);
    return NextResponse.json({ error: "Failed to update platform settings." }, { status: 500 });
  }
}
