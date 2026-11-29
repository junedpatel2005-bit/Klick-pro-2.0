import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { emitAdminNotification, emitAdminVerificationsUpdate } from "@/lib/realtime";

function isAllowedVerificationUrl(value: string | null | undefined, userId: number): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.includes("..") || trimmed.includes("\\")) return false;
  const ownPrefix = `/api/v1/professional/verification/documents/verification/${userId}/`;
  const legacyPrefix = `/api/professional/verification/documents/verification/${userId}/`;
  if (trimmed.startsWith(ownPrefix) || trimmed.startsWith(legacyPrefix)) {
    return /^\/api\/(v1\/)?professional\/verification\/documents\/verification\/\d+\/[0-9a-f-]{36}\.(pdf|jpe?g|png|webp)$/i.test(
      trimmed,
    );
  }
  return false;
}

const input = z.object({
  governmentIdUrl: z.string().max(500).nullable().optional(),
  licenseUrl: z.string().max(500).nullable().optional(),
  certificationsJson: z.string().max(10000).nullable().optional(),
  insuranceUrl: z.string().max(500).nullable().optional(),
  selfieUrl: z.string().max(500).nullable().optional(),
});

async function professionalId(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return null;
  try {
    const session = await verifySession(token);
    return session.role === "PROFESSIONAL" ? session.userId : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const userId = await professionalId(request);
  if (!userId)
    return NextResponse.json({ error: "Professional sign-in is required." }, { status: 401 });
  const [verification, reviews] = await Promise.all([
    db.professionalVerification.findUnique({ where: { userId } }),
    db.verificationDocumentReview.findMany({ where: { userId } }),
  ]);
  return NextResponse.json({ verification, reviews });
}

export async function PUT(request: NextRequest) {
  const userId = await professionalId(request);
  if (!userId)
    return NextResponse.json({ error: "Professional sign-in is required." }, { status: 401 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid verification details." }, { status: 400 });
  if (
    !isAllowedVerificationUrl(parsed.data.governmentIdUrl, userId) ||
    !isAllowedVerificationUrl(parsed.data.licenseUrl, userId) ||
    !isAllowedVerificationUrl(parsed.data.insuranceUrl, userId) ||
    !isAllowedVerificationUrl(parsed.data.selfieUrl, userId)
  ) {
    return NextResponse.json(
      { error: "Uploaded verification documents must use your account's secure upload URL." },
      { status: 400 },
    );
  }
  if (parsed.data.certificationsJson) {
    try {
      const certs = JSON.parse(parsed.data.certificationsJson);
      if (
        Array.isArray(certs) &&
        certs.some((entry) => typeof entry === "string" && entry.startsWith("/") && !isAllowedVerificationUrl(entry, userId))
      ) {
        return NextResponse.json(
          { error: "Uploaded certificate URLs must belong to your account." },
          { status: 400 },
        );
      }
    } catch {
      // Allow plain-text certificate labels if non-JSON
    }
  }
  const hasDocument = Boolean(
    parsed.data.governmentIdUrl ||
    parsed.data.licenseUrl ||
    parsed.data.certificationsJson ||
    parsed.data.insuranceUrl ||
    parsed.data.selfieUrl,
  );
  const verification = await db.professionalVerification.upsert({
    where: { userId },
    update: { ...parsed.data, status: hasDocument ? "PENDING" : "PENDING" },
    create: { userId, ...parsed.data, status: "PENDING" },
  });
  if (hasDocument) {
    emitAdminNotification({
      title: "New Verification Submitted",
      description: "A professional has uploaded documents for verification review.",
      href: "/admin/verifications",
      type: "VERIFICATION_SUBMITTED",
    });
    emitAdminVerificationsUpdate({ userId });
  }
  return NextResponse.json({ verification });
}
