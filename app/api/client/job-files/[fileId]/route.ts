import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { removeProjectFile } from "@/lib/project-file-storage";
import { logServerError } from "@/lib/server-logger";

export const runtime = "nodejs";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ fileId: string }> },
) {
  try {
    const authHeader = request.headers.get("authorization");
    const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const token = bearerToken || request.cookies.get(sessionCookie)?.value;
    if (!token) return NextResponse.json({ error: "Client sign-in is required." }, { status: 401 });

    let session;
    try {
      session = await verifySession(token);
    } catch {
      return NextResponse.json({ error: "Client sign-in is required." }, { status: 401 });
    }
    if (session.role !== "CLIENT") {
      return NextResponse.json({ error: "Client access required." }, { status: 403 });
    }

    const fileId = Number((await params).fileId);
    if (!Number.isSafeInteger(fileId) || fileId < 1) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }

    const file = await db.storedFile.findUnique({
      where: { id: fileId },
      include: { jobAttachments: { select: { id: true } } },
    });
    if (!file || file.ownerId !== session.userId || file.purpose !== "job-attachment-draft") {
      return NextResponse.json({ error: "Draft attachment not found." }, { status: 404 });
    }
    if (file.jobAttachments.length > 0) {
      return NextResponse.json(
        { error: "Remove this file from the job before deleting." },
        { status: 409 },
      );
    }

    await db.storedFile.delete({ where: { id: file.id } });
    await removeProjectFile(file.storageKey).catch(() => undefined);
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("client.job_files.delete.failed", error, {
      requestId: request.headers.get("x-request-id"),
    });
    return NextResponse.json({ error: "Unable to delete file." }, { status: 500 });
  }
}
