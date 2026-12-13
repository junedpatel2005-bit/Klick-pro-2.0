import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const localStorageRoot = path.join(process.cwd(), ".project-work-files");

export const maxProjectFileSize = 15 * 1024 * 1024;
export const maxProjectFiles = 10;
export const maxJobAttachmentSize = 100 * 1024 * 1024;
export const maxJobAttachments = 10;

type FileStorageProvider = {
  put(storageKey: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(storageKey: string): Promise<Uint8Array>;
  remove(storageKey: string): Promise<void>;
};

const allowedTypes: Record<string, string[]> = {
  ".pdf": ["application/pdf"],
  ".png": ["image/png"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".webp": ["image/webp"],
  ".doc": ["application/msword", "application/octet-stream"],
  ".docx": [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/octet-stream",
  ],
  ".txt": ["text/plain", "application/octet-stream"],
};

function assertSafeStorageKey(storageKey: string) {
  if (
    !storageKey ||
    storageKey.startsWith("/") ||
    storageKey.includes("\\") ||
    storageKey.includes("\0") ||
    storageKey.split("/").some((segment) => segment === "." || segment === "..")
  ) {
    throw new Error("Invalid storage key.");
  }
}

function localPath(storageKey: string) {
  assertSafeStorageKey(storageKey);
  const resolved = path.resolve(localStorageRoot, storageKey);
  if (!resolved.startsWith(`${path.resolve(localStorageRoot)}${path.sep}`))
    throw new Error("Invalid storage key.");
  return resolved;
}

function createLocalProvider(): FileStorageProvider {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Local file storage is disabled in production. Configure S3-compatible storage.",
    );
  }

  return {
    async put(storageKey, bytes) {
      const destination = localPath(storageKey);
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, bytes, { flag: "wx" });
    },
    get(storageKey) {
      return readFile(localPath(storageKey));
    },
    async remove(storageKey) {
      await unlink(localPath(storageKey)).catch(() => undefined);
    },
  };
}

function createS3Provider(): FileStorageProvider {
  const bucket = process.env.FILE_STORAGE_BUCKET;
  const region = process.env.FILE_STORAGE_REGION;
  if (!bucket || !region)
    throw new Error("FILE_STORAGE_BUCKET and FILE_STORAGE_REGION are required for S3 storage.");

  const client = new S3Client({
    region,
    endpoint: process.env.FILE_STORAGE_ENDPOINT || undefined,
    forcePathStyle: process.env.FILE_STORAGE_FORCE_PATH_STYLE === "true",
    credentials:
      process.env.FILE_STORAGE_ACCESS_KEY_ID && process.env.FILE_STORAGE_SECRET_ACCESS_KEY
        ? {
            accessKeyId: process.env.FILE_STORAGE_ACCESS_KEY_ID,
            secretAccessKey: process.env.FILE_STORAGE_SECRET_ACCESS_KEY,
          }
        : undefined,
  });

  return {
    async put(storageKey, bytes, contentType) {
      assertSafeStorageKey(storageKey);
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: storageKey,
          Body: bytes,
          ContentType: contentType,
        }),
      );
    },
    async get(storageKey) {
      assertSafeStorageKey(storageKey);
      const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }));
      if (!result.Body) throw new Error("Stored file has no content.");
      return new Uint8Array(await result.Body.transformToByteArray());
    },
    async remove(storageKey) {
      assertSafeStorageKey(storageKey);
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: storageKey }));
    },
  };
}

let storageProvider: FileStorageProvider | undefined;

function shouldUseS3Storage() {
  const provider = process.env.FILE_STORAGE_PROVIDER?.trim().toLowerCase();
  if (provider === "s3") return true;
  if (provider === "local") return false;
  return Boolean(process.env.FILE_STORAGE_BUCKET?.trim());
}

function getStorageProvider() {
  if (!storageProvider) {
    storageProvider = shouldUseS3Storage() ? createS3Provider() : createLocalProvider();
  }
  return storageProvider;
}

function startsWith(bytes: Uint8Array, signature: number[]) {
  return signature.every((value, index) => bytes[index] === value);
}

function hasExpectedSignature(extension: string, bytes: Uint8Array) {
  switch (extension) {
    case ".pdf":
      return startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]);
    case ".png":
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case ".jpg":
    case ".jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case ".webp":
      return (
        startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        startsWith(bytes.slice(8), [0x57, 0x45, 0x42, 0x50])
      );
    case ".doc":
      return startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    case ".docx":
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
    case ".txt":
      return !bytes.includes(0);
    default:
      return false;
  }
}

export function validateProjectFile(file: File, bytes: Uint8Array) {
  const extension = path.extname(file.name).toLowerCase();
  if (!allowedTypes[extension]) return "Use a PDF, image, Word document, or text document.";
  if (file.size <= 0) return "Empty files cannot be uploaded.";
  if (file.size > maxProjectFileSize) return "Each file must be 15 MB or smaller.";
  if (file.type && !allowedTypes[extension].includes(file.type))
    return "The file type does not match its extension.";
  if (!hasExpectedSignature(extension, bytes))
    return "The file contents do not match the selected file type.";
  return null;
}

export function sanitizeUploadFileName(rawName: string | null | undefined, fallback = "attachment"): string {
  const normalized = (rawName ?? "").replace(/\\/g, "/");
  const base = Array.from(path.posix.basename(normalized))
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("")
    .replace(/["/\\]+/g, "")
    .trim();
  const strippedLeadingDots = base.replace(/^\.+/, "");
  const clean = strippedLeadingDots.slice(0, 220);
  return clean || fallback;
}

export function createProjectStorageKey(projectId: number, fileName: string) {
  return `projects/${projectId}/${randomUUID()}${path.extname(fileName).toLowerCase()}`;
}

export function createVerificationStorageKey(userId: number, fileName: string) {
  return `verification/${userId}/${randomUUID()}${path.extname(fileName).toLowerCase()}`;
}

export function createJobAttachmentStorageKey(userId: number, fileName: string) {
  const safeExt = path.extname(fileName).toLowerCase().replace(/[^.a-z0-9]/g, "");
  return `jobs/${userId}/${randomUUID()}${safeExt}`;
}

const blockedJobExtensions = new Set([
  ".exe",
  ".bat",
  ".cmd",
  ".com",
  ".msi",
  ".scr",
  ".pif",
  ".vbs",
  ".vbe",
  ".js",
  ".jse",
  ".mjs",
  ".cjs",
  ".wsf",
  ".wsh",
  ".ps1",
  ".psm1",
  ".sh",
  ".bash",
  ".zsh",
  ".csh",
  ".dll",
  ".sys",
  ".cpl",
  ".hta",
  ".html",
  ".htm",
  ".xhtml",
  ".swf",
  ".php",
  ".phtml",
  ".asp",
  ".aspx",
  ".jsp",
  ".lnk",
  ".reg",
  ".inf",
]);

const jobExtensionMimeMap: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".avi": "video/x-msvideo",
  ".mkv": "video/x-matroska",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".csv": "text/csv",
  ".txt": "text/plain",
  ".rtf": "application/rtf",
  ".json": "application/json",
  ".zip": "application/zip",
  ".rar": "application/vnd.rar",
  ".7z": "application/x-7z-compressed",
};

export function inferJobAttachmentMime(fileName: string, reportedMime?: string | null): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext && jobExtensionMimeMap[ext]) {
    return jobExtensionMimeMap[ext];
  }
  const clean = reportedMime?.trim().toLowerCase();
  if (clean && !clean.includes("html") && !clean.includes("javascript")) {
    return clean;
  }
  return "application/octet-stream";
}

export function validateJobAttachmentFile(file: File, bytes: Uint8Array): string | null {
  const extension = path.extname(file.name).toLowerCase();
  if (extension && blockedJobExtensions.has(extension)) {
    return "Executable and web script files cannot be uploaded for security reasons.";
  }
  if (file.size <= 0) return "Empty files cannot be uploaded.";
  if (file.size > maxJobAttachmentSize) return "Each file must be 100 MB or smaller.";
  // Reject Windows PE (MZ) or Linux ELF executables regardless of renamed extension
  if (
    (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) ||
    (bytes.length >= 4 &&
      bytes[0] === 0x7f &&
      bytes[1] === 0x45 &&
      bytes[2] === 0x4c &&
      bytes[3] === 0x46)
  ) {
    return "Executable binary files are not permitted.";
  }
  return null;
}

export async function storeProjectFile(
  storageKey: string,
  bytes: Uint8Array,
  contentType = "application/octet-stream",
) {
  await getStorageProvider().put(storageKey, bytes, contentType);
}

export async function readProjectFile(storageKey: string) {
  return getStorageProvider().get(storageKey);
}

export function isProjectFileNotFound(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    code?: string;
    Code?: string;
    name?: string;
    message?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    candidate.code === "ENOENT" ||
    candidate.name === "NoSuchKey" ||
    candidate.Code === "NoSuchKey" ||
    candidate.$metadata?.httpStatusCode === 404 ||
    // AWS S3 returns AccessDenied mentioning s3:ListBucket when GetObject targets a missing key without ListBucket permission.
    ((candidate.name === "AccessDenied" || candidate.Code === "AccessDenied") &&
      typeof candidate.message === "string" &&
      candidate.message.includes("s3:ListBucket"))
  );
}

export async function removeProjectFile(storageKey: string) {
  await getStorageProvider().remove(storageKey);
}
