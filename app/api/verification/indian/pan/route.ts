import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sessionCookie, verifySession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { AuthBridgeError } from "@/lib/verification/adapters/authbridge.adapter";
import { verificationService } from "@/services/verification.service";

const PanInputSchema = z.object({
  panNumber: z
    .string({ error: "PAN number is required." })
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/,
      "Invalid PAN format. Must be 10 characters (e.g. ABCDE1234F).",
    ),
  consent: z.literal(true, {
    error: "You must consent to PAN verification before continuing.",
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

  if (!rateLimit(`verify-pan:${current.userId}`, 5, 15 * 60_000)) {
    return NextResponse.json(
      { error: "Too many PAN verification attempts. Please try again shortly." },
      { status: 429 },
    );
  }

  const rawJson = (await request.json().catch(() => null)) as unknown;
  const parsed = PanInputSchema.safeParse(rawJson);

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid PAN number format.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  if (!parsed.data.consent) {
    return NextResponse.json(
      { error: "Please accept the identity verification consent to proceed." },
      { status: 400 },
    );
  }

  try {
    const result = await verificationService.verifyIndianPan(
      current.userId,
      parsed.data.panNumber,
      parsed.data.consent,
    );
    return NextResponse.json({
      success: true,
      inquiryId: result.inquiryId,
      status: result.status,
      maskedPan: result.maskedPan,
      registeredName: result.registeredName,
      nameMatchScore: result.nameMatchScore,
      message: result.message,
    });
  } catch (error) {
    if (error instanceof AuthBridgeError) {
      return NextResponse.json({ error: error.message }, { status: error.httpStatus });
    }
    console.error("verification.pan.failed", {
      userId: current.userId,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json({ error: "PAN verification failed." }, { status: 500 });
  }
}
