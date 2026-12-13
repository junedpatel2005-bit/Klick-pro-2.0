import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { isProjectFileNotFound, readProjectFile, sanitizeUploadFileName } from "@/lib/project-file-storage";
import { logServerError } from "@/lib/server-logger";
import { resolveRouteEntityId } from "@/lib/secure-link";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ fileId: string }> },
) {
  try {
    const token = request.cookies.get(sessionCookie)?.value;
    if (!token) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const session = await verifySession(token);
    const fileId = resolveRouteEntityId((await params).fileId, "file", { allowNumeric: true });
    if (!fileId)
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    const file = await db.storedFile.findUnique({ where: { id: fileId } });
    const isProjectWork = file?.purpose.startsWith("project-work:");
    const isProjectDispute = file?.purpose.startsWith("project-dispute:");
    if (!file || (!isProjectWork && !isProjectDispute))
      return NextResponse.json({ error: "File not found." }, { status: 404 });

    const prefix = isProjectWork ? "project-work:" : "project-dispute:";
    const projectId = Number(file.purpose.slice(prefix.length));
    const project = await db.projectTracking.findFirst({
      where:
        session.role === "ADMIN"
          ? { id: projectId }
          : {
              id: projectId,
              OR: [{ clientId: session.userId }, { professionalId: session.userId }],
            },
      select: { id: true },
    });
    if (!project) return NextResponse.json({ error: "File not found." }, { status: 404 });
    const bytes = await readProjectFile(file.storageKey);
    const safeName = sanitizeUploadFileName(file.fileName, "attachment");
    const encodedName = encodeURIComponent(safeName);
    const body = new Uint8Array(bytes.byteLength);
    body.set(bytes);
    const wantsDownload = request.nextUrl.searchParams.get("download") === "1";
    const disposition =
      !wantsDownload &&
      (file.mimeType.startsWith("image/") ||
        file.mimeType === "application/pdf" ||
        file.mimeType.startsWith("video/") ||
        file.mimeType.startsWith("audio/") ||
        file.mimeType.startsWith("text/"))
        ? "inline"
        : "attachment";
    return new NextResponse(body.buffer, {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.sizeBytes),
        "Content-Disposition": `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodedName}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (isProjectFileNotFound(error))
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    logServerError("project.file.read.failed", error, {
      requestId: request.headers.get("x-request-id"),
    });
    return NextResponse.json(
      { error: "Unable to access this file right now. Please try again." },
      { status: 500 },
    );
  }
}
