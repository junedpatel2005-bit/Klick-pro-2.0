import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit-log";
import { sessionCookie, verifySession } from "@/lib/auth";
import { isProjectFileNotFound, readProjectFile } from "@/lib/project-file-storage";
import { logServerError } from "@/lib/server-logger";

export const runtime = "nodejs";

const contentTypes: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const VERIFICATION_STORAGE_KEY_REGEX =
  /^verification\/(\d+)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpe?g|png|webp)$/i;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ storageKey: string[] }> },
) {
  try {
    const token = request.cookies.get(sessionCookie)?.value;
    if (!token) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const session = await verifySession(token);
    const { storageKey: segments } = await context.params;
    if (
      !Array.isArray(segments) ||
      segments.some((segment) => segment === "." || segment === ".." || /[\\\0]/.test(segment))
    ) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }
    const storageKey = segments.join("/");
    const keyMatch = storageKey.match(VERIFICATION_STORAGE_KEY_REGEX);
    if (!keyMatch) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }
    const ownerId = Number(keyMatch[1]);
    if (
      session.role !== "ADMIN" &&
      (session.role !== "PROFESSIONAL" || ownerId !== session.userId)
    ) {
      return NextResponse.json({ error: "You cannot access this document." }, { status: 403 });
    }

    const bytes = await readProjectFile(storageKey);
    const fileName = path.basename(storageKey);
    const body = new Uint8Array(bytes.byteLength);
    body.set(bytes);
    void recordAudit({
      action: "verification.document.viewed",
      actorId: session.userId,
      entityId: storageKey,
      entityType: "VerificationDocument",
      requestId: request.headers.get("x-request-id"),
    });
    return new NextResponse(body.buffer, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="${fileName}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Type":
          contentTypes[path.extname(fileName).toLowerCase()] ?? "application/octet-stream",
      },
    });
  } catch (error) {
    if (isProjectFileNotFound(error)) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }
    logServerError("professional.verification.document.read.failed", error, {
      requestId: request.headers.get("x-request-id"),
    });
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }
}
