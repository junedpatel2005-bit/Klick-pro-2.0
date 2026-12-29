import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sessionCookie, verifySession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { AuthBridgeError } from "@/lib/verification/adapters/authbridge.adapter";
import { verificationService } from "@/services/verification.service";

const DigiLockerStartSchema = z.object({
  consent: z.literal(true, {
    error: "You must consent to DigiLocker verification before continuing.",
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

  if (!rateLimit(`verify-digilocker:${current.userId}`, 5, 15 * 60_000)) {
    return NextResponse.json(
      { error: "Too many DigiLocker requests. Please try again shortly." },
      { status: 429 },
    );
  }

  const parsed = DigiLockerStartSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success || !parsed.data.consent) {
    return NextResponse.json(
      { error: "Please accept the identity verification consent to proceed." },
      { status: 400 },
    );
  }

  const appOrigin = (
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    request.nextUrl.origin
  ).replace(/\/+$/, "");

  const returnUrl = `${appOrigin}/verification?authbridge=digilocker`;
  const callbackUrl = `${appOrigin}/api/webhooks/authbridge`;

  try {
    const result = await verificationService.initiateAuthBridgeAadhaar(
      current.userId,
      returnUrl,
      callbackUrl,
      parsed.data.consent,
    );
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AuthBridgeError) {
      return NextResponse.json({ error: error.message }, { status: error.httpStatus });
    }
    console.error("verification.digilocker.start.failed", {
      userId: current.userId,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json({ error: "Unable to start DigiLocker verification." }, { status: 500 });
  }
}
