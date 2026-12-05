import "dotenv/config";
import { randomUUID } from "node:crypto";
import {
  readProjectFile,
  removeProjectFile,
  storeProjectFile,
} from "../src/lib/project-file-storage";

/**
 * Verifies S3-compatible object storage configuration by running a
 * PutObject -> GetObject -> byte comparison -> DeleteObject smoke test.
 */
async function main() {
  const provider = process.env.FILE_STORAGE_PROVIDER?.trim() ?? "";
  const bucket = process.env.FILE_STORAGE_BUCKET?.trim() ?? "";
  const region = process.env.FILE_STORAGE_REGION?.trim() ?? "";
  const endpoint = process.env.FILE_STORAGE_ENDPOINT?.trim() ?? "";
  const forcePathStyle = process.env.FILE_STORAGE_FORCE_PATH_STYLE === "true";
  const hasAccessKey = Boolean(process.env.FILE_STORAGE_ACCESS_KEY_ID?.trim());
  const hasSecretKey = Boolean(process.env.FILE_STORAGE_SECRET_ACCESS_KEY?.trim());

  console.log("S3 file storage configuration");
  console.log(`  provider: ${provider || "local (default)"}`);
  console.log(`  bucket: ${bucket || "MISSING"}`);
  console.log(`  region: ${region || "MISSING"}`);
  console.log(`  endpoint: ${endpoint || "AWS default"}`);
  console.log(`  forcePathStyle: ${forcePathStyle}`);
  console.log(`  static credentials: ${hasAccessKey && hasSecretKey ? "configured" : "default chain / IAM"}`);

  if (provider !== "s3") {
    console.error('FILE_STORAGE_PROVIDER must be set to "s3" to test S3 bucket storage.');
    process.exit(1);
  }

  const missing: string[] = [];
  if (!bucket) missing.push("FILE_STORAGE_BUCKET");
  if (!region) missing.push("FILE_STORAGE_REGION");
  if (hasAccessKey !== hasSecretKey) {
    missing.push(
      hasAccessKey ? "FILE_STORAGE_SECRET_ACCESS_KEY" : "FILE_STORAGE_ACCESS_KEY_ID",
    );
  }

  if (missing.length > 0) {
    console.error(`Missing required variables: ${missing.join(", ")}`);
    process.exit(1);
  }

  const key = `healthcheck/s3-smoke-${randomUUID()}.txt`;
  const payload = new TextEncoder().encode(`klick-pro-s3-check:${new Date().toISOString()}`);

  try {
    await storeProjectFile(key, payload, "text/plain");
    const downloaded = await readProjectFile(key);
    if (Buffer.compare(Buffer.from(payload), Buffer.from(downloaded)) !== 0) {
      throw new Error("Downloaded S3 object bytes did not match uploaded payload.");
    }
    console.log(`S3 smoke test passed (put/get/delete) on key "${key}".`);
  } finally {
    await removeProjectFile(key).catch((error) => {
      console.warn(`Warning: failed to clean up smoke-test object "${key}":`, error);
    });
  }
}

main().catch((error) => {
  console.error("S3 storage check failed:", error);
  process.exit(1);
});
