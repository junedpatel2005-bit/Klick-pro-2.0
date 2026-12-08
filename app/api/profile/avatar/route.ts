import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import {
  isProjectFileNotFound,
  readProjectFile,
  removeProjectFile,
  storeProjectFile,
} from "@/lib/project-file-storage";

export const runtime = "nodejs";

const allowedTypes = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
]);
const maxAvatarSize = 5 * 1024 * 1024;

function hasValidImageMagicBytes(mime: string, bytes: Uint8Array): boolean {
  if (mime === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mime === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

/**
 * Extracts the stored avatar key when an existing avatarUrl points to this user's proxy endpoint.
 */
function extractAvatarStorageKey(
  avatarUrl: string | null | undefined,
  userId: number,
): string | null {
  if (!avatarUrl) return null;
  try {
    const key = new URL(avatarUrl, "http://localhost").searchParams.get("key");
    if (!key) return null;
    const expectedPrefix = `avatars/${userId}/`;
    if (!key.startsWith(expectedPrefix) || key.includes("..")) return null;
    const parts = key.split("/");
    return parts.length === 3 && parts[2] ? key : null;
  } catch {
    return null;
  }
}

async function getSession(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return null;
  try {
    return await verifySession(token);
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const session = await getSession(request);
  if (!session || (session.role !== "CLIENT" && session.role !== "PROFESSIONAL")) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File))
    return NextResponse.json({ error: "Choose an image to upload." }, { status: 400 });
  const extension = allowedTypes.get(file.type);
  if (!extension)
    return NextResponse.json({ error: "Use a JPG, PNG, or WebP image." }, { status: 400 });
  if (file.size <= 0 || file.size > maxAvatarSize)
    return NextResponse.json(
      { error: "Profile images must be smaller than 5 MB." },
      { status: 400 },
    );

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  if (!hasValidImageMagicBytes(file.type, rawBytes)) {
    return NextResponse.json(
      { error: "The uploaded file contents do not match a valid JPG, PNG, or WebP image." },
      { status: 400 },
    );
  }

  let sanitizedBuffer: Buffer;
  try {
    const pipeline = sharp(rawBytes, { limitInputPixels: 25_000_000 }).rotate();
    sanitizedBuffer =
      extension === ".png"
        ? await pipeline.png().toBuffer()
        : extension === ".webp"
          ? await pipeline.webp({ quality: 90 }).toBuffer()
          : await pipeline.jpeg({ quality: 90 }).toBuffer();
  } catch {
    return NextResponse.json({ error: "Invalid or corrupted image file." }, { status: 400 });
  }

  const existingUser = await db.user.findUnique({
    where: { id: session.userId },
    select: { avatarUrl: true },
  });
  const previousStorageKey = extractAvatarStorageKey(existingUser?.avatarUrl, session.userId);

  const storageKey = `avatars/${session.userId}/${randomUUID()}${extension}`;
  await storeProjectFile(storageKey, new Uint8Array(sanitizedBuffer), file.type);
  const avatarUrl = `/api/profile/avatar?key=${encodeURIComponent(storageKey)}`;
  const safeFileName = path.basename(file.name || `avatar${extension}`).slice(0, 220) || `avatar${extension}`;
  try {
    await db.$transaction(async (tx) => {
      await tx.storedFile.create({
        data: {
          ownerId: session.userId,
          purpose: "profile-avatar",
          fileName: safeFileName,
          mimeType: file.type,
          sizeBytes: sanitizedBuffer.byteLength,
          storageKey,
          isPublic: true,
        },
      });
      await tx.user.update({ where: { id: session.userId }, data: { avatarUrl } });
      if (session.role === "CLIENT") {
        await tx.clientProfile.updateMany({
          where: { userId: session.userId },
          data: { profilePhotoUrl: avatarUrl },
        });
      }
      if (previousStorageKey && previousStorageKey !== storageKey) {
        await tx.storedFile.deleteMany({
          where: { storageKey: previousStorageKey },
        });
      }
    });
  } catch (error) {
    await removeProjectFile(storageKey).catch(() => undefined);
    throw error;
  }

  if (previousStorageKey && previousStorageKey !== storageKey) {
    await removeProjectFile(previousStorageKey).catch(() => undefined);
  }
  return NextResponse.json({ avatarUrl });
}

export async function GET(request: NextRequest) {
  const key = new URL(request.url).searchParams.get("key");
  if (!key || !key.startsWith("avatars/") || key.includes("..")) {
    return new NextResponse(null, { status: 404 });
  }

  // Ensure key conforms to avatars/{userId}/{filename}
  const keyParts = key.split("/");
  if (keyParts.length !== 3 || !keyParts[1] || !/^\d+$/.test(keyParts[1])) {
    return new NextResponse(null, { status: 404 });
  }

  try {
    const bytes = await readProjectFile(key);
    const extension = key.slice(key.lastIndexOf(".")).toLowerCase();
    const contentType =
      extension === ".png" ? "image/png" : extension === ".webp" ? "image/webp" : "image/jpeg";
    return new NextResponse(bytes as BodyInit, {
      headers: {
        "content-type": contentType,
        "x-content-type-options": "nosniff",
        "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (error) {
    if (isProjectFileNotFound(error)) return new NextResponse(null, { status: 404 });
    return new NextResponse(null, { status: 500 });
  }
}
