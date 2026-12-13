import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { sessionCookie, verifySession } from "@/lib/auth";

export type AdminSession = Awaited<ReturnType<typeof verifySession>>;

export type AdminAuthResult =
  | { ok: true; session: AdminSession }
  | { ok: false; response: NextResponse };

/**
 * Verifies that the request belongs to an authenticated ADMIN session,
 * returning 401 when unauthenticated/expired and 403 when signed in with a non-admin role.
 */
export async function requireAdminApi(request?: NextRequest): Promise<AdminAuthResult> {
  const token = request
    ? request.cookies.get(sessionCookie)?.value
    : (await cookies()).get(sessionCookie)?.value;

  if (!token) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Admin sign-in is required." }, { status: 401 }),
    };
  }

  let session: AdminSession;
  try {
    session = await verifySession(token);
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Admin sign-in is required." }, { status: 401 }),
    };
  }

  if (session.role !== "ADMIN") {
    return {
      ok: false,
      response: NextResponse.json({ error: "Admin access required." }, { status: 403 }),
    };
  }

  return { ok: true, session };
}
