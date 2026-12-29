import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sessionCookie, verifySession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { AuthBridgeError } from "@/lib/verification/adapters/authbridge.adapter";
import { verificationService } from "@/services/verification.service";

const AadhaarInputSchema = z.object({
  aadhaarNumber: z
    .string({ error: "Aadhaar number is required." })
    .trim()
    .regex(/^[\d\s-]{12,16}$/, "Invalid Aadhaar format. Must be a 12-digit number."),
  consent: z.literal(true, {
    error: "You must consent to Aadhaar verification before continuing.",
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
  } catch {
    return NextResponse.json({ error: "Sign-in is required." }, { status: 401 });
  }
  if (current.role !== "PROFESSIONAL" && current.role !== "CLIENT") {
    return NextResponse.json({ error: "Client or professional access required." }, { status: 403 });
  }

  if (!rateLimit(`verify-aadhaar:${current.userId}`, 5, 15 * 60_000)) {
    return NextResponse.json(
      { error: "Too many Aadhaar verification attempts. Please try again shortly." },
      { status: 429 },
    );
  }

  const rawJson = (await request.json().catch(() => null)) as unknown;
  const parsed = AadhaarInputSchema.safeParse(rawJson);

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid Aadhaar number format.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  if (!parsed.data.consent) {
    return NextResponse.json(
      { error: "Please accept the identity verification consent to proceed." },
      { status: 400 },
    );
  }

  try {
    const result = await verificationService.verifyIndianAadhaar(
      current.userId,
      parsed.data.aadhaarNumber,
      parsed.data.consent,
    );
    return NextResponse.json({
      success: true,
      inquiryId: result.inquiryId,
      status: result.status,
      maskedAadhaar: result.maskedAadhaar,
      registeredName: result.registeredName,
      message: result.message,
    });
  } catch (error) {
    if (error instanceof AuthBridgeError) {
      return NextResponse.json({ error: error.message }, { status: error.httpStatus });
    }
    console.error("verification.aadhaar.failed", {
      userId: current.userId,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json({ error: "Aadhaar verification failed." }, { status: 500 });
  }
}
