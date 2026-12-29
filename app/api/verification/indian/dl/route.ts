import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sessionCookie, verifySession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { AuthBridgeError } from "@/lib/verification/adapters/authbridge.adapter";
import { verificationService } from "@/services/verification.service";

const DlInputSchema = z.object({
  dlNumber: z
    .string({ error: "Driving licence number is required." })
    .trim()
    .min(6, "Enter a valid driving licence number.")
    .max(30, "Driving licence number is too long."),
  dob: z
    .string({ error: "Date of birth is required." })
    .trim()
    .regex(/^\d{2}-\d{2}-\d{4}$/, "Date of birth must be in DD-MM-YYYY format."),
  consent: z.literal(true, {
    error: "You must consent to driving licence verification before continuing.",
  }),
});

export async function POST(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) {
    return NextResponse.json({ error: "Sign-in is required." }, { status: 401 });
  }

  let current;
  try {
    current = await verifySession(token);
    if (current.role !== "PROFESSIONAL" && current.role !== "CLIENT") {
      return NextResponse.json({ error: "Client or professional sign-in is required." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Sign-in is required." }, { status: 401 });
  }

  if (!rateLimit(`verify-dl:${current.userId}`, 5, 15 * 60_000)) {
    return NextResponse.json(
      { error: "Too many driving licence attempts. Please try again shortly." },
      { status: 429 },
    );
  }

  const parsed = DlInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid driving licence details." },
      { status: 400 },
    );
  }

  if (!parsed.data.consent) {
    return NextResponse.json(
      { error: "Please accept the identity verification consent to proceed." },
      { status: 400 },
    );
  }

  try {
    const result = await verificationService.verifyIndianDrivingLicense(
      current.userId,
      parsed.data.dlNumber,
      parsed.data.dob,
      parsed.data.consent,
    );
    return NextResponse.json({
      success: true,
      inquiryId: result.inquiryId,
      status: result.status,
      maskedLicense: result.maskedLicense,
      registeredName: result.registeredName,
      message: result.message,
    });
  } catch (error) {
    if (error instanceof AuthBridgeError) {
      return NextResponse.json({ error: error.message }, { status: error.httpStatus });
    }
    console.error("verification.dl.failed", {
      userId: current.userId,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json({ error: "Driving licence verification failed." }, { status: 500 });
  }
}
