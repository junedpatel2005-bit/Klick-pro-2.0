import { NextRequest, NextResponse } from "next/server";
import { sessionCookie, verifySession } from "@/lib/auth";
import { AuthBridgeError } from "@/lib/verification/adapters/authbridge.adapter";
import { verificationService } from "@/services/verification.service";

export async function GET(request: NextRequest) {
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

  const inquiryId =
    request.nextUrl.searchParams.get("inquiryId")?.trim() ||
    request.nextUrl.searchParams.get("ts_trans_id")?.trim() ||
    undefined;

  try {
    const result = await verificationService.syncAuthBridgeDigiLockerStatus(
      current.userId,
      inquiryId,
    );
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof AuthBridgeError) {
      return NextResponse.json({ error: error.message }, { status: error.httpStatus });
    }
    if (error instanceof Error && error.message.includes("not found")) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    console.error("verification.digilocker.status.failed", {
      userId: current.userId,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      { error: "Unable to check DigiLocker verification status." },
      { status: 500 },
    );
  }
}
