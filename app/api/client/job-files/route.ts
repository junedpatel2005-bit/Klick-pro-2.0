import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import {
  createJobAttachmentStorageKey,
  inferJobAttachmentMime,
  maxJobAttachments,
  removeProjectFile,
  sanitizeUploadFileName,
  storeProjectFile,
  validateJobAttachmentFile,
} from "@/lib/project-file-storage";
import { logServerError } from "@/lib/server-logger";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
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

    const user = await db.user.findUnique({
      where: { id: session.userId },
      select: { id: true, isActive: true },
    });
    if (!user?.isActive) {
      return NextResponse.json({ error: "Account not active." }, { status: 403 });
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Unable to read uploaded files. Each file must be 100 MB or smaller." },
        { status: 400 },
      );
    }
    const files = form.getAll("files").filter((value): value is File => value instanceof File);
    if (!files.length || files.length > maxJobAttachments) {
      return NextResponse.json(
        { error: `Choose between 1 and ${maxJobAttachments} valid files.` },
        { status: 400 },
      );
    }

    const uploadFiles = await Promise.all(
      files.map(async (file) => ({
        file,
        safeName: sanitizeUploadFileName(file.name, "attachment"),
        bytes: new Uint8Array(await file.arrayBuffer()),
      })),
    );
    for (const { file, safeName, bytes } of uploadFiles) {
      const error = validateJobAttachmentFile(file, bytes);
      if (error) {
        return NextResponse.json({ error: `${safeName}: ${error}` }, { status: 400 });
      }
    }

    const stored: { id?: number; storageKey: string }[] = [];
    const attachments: Array<{
      storedFileId: number;
      fileName: string;
      fileType: string;
      fileSize: number;
      previewUrl: string;
    }> = [];

    try {
      for (const { file, safeName, bytes } of uploadFiles) {
        const mimeType = inferJobAttachmentMime(safeName, file.type);
        const storageKey = createJobAttachmentStorageKey(user.id, safeName);
        await storeProjectFile(storageKey, bytes, mimeType);
        const item: { id?: number; storageKey: string } = { storageKey };
        stored.push(item);

        const safeFileName = safeName;
        const extLabel = path.extname(safeFileName).replace(/^\./, "").toUpperCase();
        const record = await db.storedFile.create({
          data: {
            ownerId: user.id,
            purpose: "job-attachment-draft",
            fileName: safeFileName,
            mimeType,
            sizeBytes: bytes.byteLength,
            storageKey,
            isPublic: false,
          },
        });
        item.id = record.id;
        attachments.push({
          storedFileId: record.id,
          fileName: safeFileName,
          fileType: mimeType || extLabel || "application/octet-stream",
          fileSize: bytes.byteLength,
          previewUrl: `/api/marketplace/job-files/${record.id}`,
        });
      }
      return NextResponse.json({ attachments }, { status: 201 });
    } catch (error) {
      const ids = stored.map((entry) => entry.id).filter((id): id is number => Boolean(id));
      if (ids.length) {
        await db.storedFile.deleteMany({ where: { id: { in: ids } } }).catch(() => undefined);
      }
      await Promise.all(
        stored.map((entry) => removeProjectFile(entry.storageKey).catch(() => undefined)),
      );
      throw error;
    }
  } catch (error) {
    logServerError("client.job_files.upload.failed", error, {
      requestId: request.headers.get("x-request-id"),
    });
    return NextResponse.json(
      { error: "Unable to upload files right now. Please try again." },
      { status: 500 },
    );
  }
}
