import "dotenv/config";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

const ENCRYPTION_MAGIC = "KPRO_BACKUP_ENC_V1:";

function resolveBackupKey(required: boolean): Buffer | null {
  const raw = process.env.BACKUP_ENCRYPTION_KEY?.trim() || "";
  if (!raw) {
    if (required || process.env.NODE_ENV === "production") {
      throw new Error(
        "BACKUP_ENCRYPTION_KEY is required to encrypt/decrypt backups safely.",
      );
    }
    return null;
  }
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

export function encryptBackupText(plaintext: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENCRYPTION_MAGIC}${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptBackupText(payload: string, key: Buffer): string {
  if (!payload.startsWith(ENCRYPTION_MAGIC)) {
    throw new Error("Invalid encrypted backup header.");
  }
  const parts = payload.slice(ENCRYPTION_MAGIC.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted backup structure.");
  }
  const [ivB64, tagB64, dataB64] = parts as [string, string, string];
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

/**
 * Topologically orders tables so referenced parent tables are restored before
 * referencing child tables, preventing foreign-key constraint failures.
 */
export function sortTablesByDependencies(
  tables: string[],
  edges: Array<{ child: string; parent: string }>,
): string[] {
  const tableSet = new Set(tables);
  const inDegree = new Map<string, number>();
  const childrenMap = new Map<string, string[]>();

  for (const t of tables) {
    inDegree.set(t, 0);
    childrenMap.set(t, []);
  }

  for (const { child, parent } of edges) {
    if (!tableSet.has(child) || !tableSet.has(parent) || child === parent) continue;
    childrenMap.get(parent)!.push(child);
    inDegree.set(child, (inDegree.get(child) ?? 0) + 1);
  }

  const queue: string[] = tables.filter((t) => (inDegree.get(t) ?? 0) === 0).sort();
  const ordered: string[] = [];

  while (queue.length > 0) {
    const node = queue.shift()!;
    ordered.push(node);
    for (const child of childrenMap.get(node) ?? []) {
      const next = (inDegree.get(child) ?? 0) - 1;
      inDegree.set(child, next);
      if (next === 0) queue.push(child);
    }
    queue.sort();
  }

  for (const t of tables) {
    if (!ordered.includes(t)) ordered.push(t);
  }
  return ordered;
}

function timestampStr(): string {
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

async function performNativeDump(urlStr: string, backupsDir: string, encKey: Buffer | null): Promise<string | null> {
  try {
    execFileSync("pg_dump", ["--version"], { stdio: "ignore" });
  } catch {
    return null;
  }

  const filename = `klickpro_backup_${timestampStr()}.sql`;
  const targetPath = path.join(backupsDir, filename);

  try {
    const parsed = new URL(urlStr);
    const dbName = parsed.pathname.replace(/^\//, "");
    const args = [
      ...(parsed.hostname ? ["-h", parsed.hostname] : []),
      ...(parsed.port ? ["-p", parsed.port] : []),
      ...(parsed.username ? ["-U", decodeURIComponent(parsed.username)] : []),
      "-f",
      targetPath,
      "--no-owner",
      "--no-privileges",
      dbName,
    ];
    console.log(`Running native pg_dump to ${filename}...`);
    execFileSync("pg_dump", args, {
      stdio: "inherit",
      env: {
        ...process.env,
        ...(parsed.password ? { PGPASSWORD: decodeURIComponent(parsed.password) } : {}),
        ...(parsed.searchParams.get("sslmode")
          ? { PGSSLMODE: parsed.searchParams.get("sslmode")! }
          : {}),
      },
    });
    if (encKey) {
      const rawSql = fs.readFileSync(targetPath, "utf8");
      const encPath = `${targetPath}.enc`;
      fs.writeFileSync(encPath, encryptBackupText(rawSql, encKey), "utf8");
      fs.unlinkSync(targetPath);
      return encPath;
    }
    return targetPath;
  } catch (err) {
    console.warn("Native pg_dump failed, falling back to JSON snapshot...", err);
    return null;
  }
}

async function performJsonSnapshot(urlStr: string, backupsDir: string, encKey: Buffer | null): Promise<string> {
  const pool = new Pool({ connectionString: urlStr, max: 2 });
  const client = await pool.connect();
  const baseName = `db_snapshot_${timestampStr()}.json`;
  const targetPath = path.join(backupsDir, encKey ? `${baseName}.enc` : baseName);

  try {
    console.log("Inspecting public tables and FK order in PostgreSQL...");
    const tablesRes = await client.query<{ table_name: string }>(
      `SELECT table_name 
       FROM information_schema.tables 
       WHERE table_schema = 'public' 
         AND table_type = 'BASE TABLE'
         AND table_name NOT LIKE '_prisma_%'
       ORDER BY table_name ASC`,
    );

    const fkRes = await client.query<{ child: string; parent: string }>(
      `SELECT tc.table_name AS child, ccu.table_name AS parent
       FROM information_schema.table_constraints AS tc
       JOIN information_schema.constraint_column_usage AS ccu
         ON ccu.constraint_name = tc.constraint_name
        AND ccu.table_schema = tc.table_schema
       WHERE tc.constraint_type = 'FOREIGN KEY'
         AND tc.table_schema = 'public'`,
    );

    const tables = sortTablesByDependencies(
      tablesRes.rows.map((r) => r.table_name),
      fkRes.rows,
    );

    const snapshotData: Record<string, unknown[]> = {};
    let totalRows = 0;

    function assertSafeIdentifier(name: string): string {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
        throw new Error(`Unsafe SQL identifier in backup: ${name}`);
      }
      return name;
    }

    for (const rawTable of tables) {
      const table = assertSafeIdentifier(rawTable);
      const res = await client.query(`SELECT * FROM "${table}"`);
      snapshotData[table] = res.rows;
      totalRows += res.rows.length;
    }

    const payload = {
      meta: {
        timestamp: new Date().toISOString(),
        tablesCount: tables.length,
        totalRows,
        restoreOrder: tables,
        encrypted: Boolean(encKey),
        databaseUrlRedacted: urlStr.replace(/:[^:@]+@/, ":****@"),
      },
      tables: snapshotData,
    };

    const jsonStr = JSON.stringify(payload, null, 2);
    fs.writeFileSync(targetPath, encKey ? encryptBackupText(jsonStr, encKey) : jsonStr, "utf8");
    console.log(`Snapshot saved (${encKey ? "AES-256-GCM encrypted" : "plaintext dev"}): ${targetPath}`);
    return targetPath;
  } finally {
    client.release();
    await pool.end();
  }
}

async function restoreJsonSnapshot(filePath: string, urlStr: string) {
  if (!fs.existsSync(filePath)) {
    console.error(`Backup file not found: ${filePath}`);
    process.exit(1);
  }

  let raw = fs.readFileSync(filePath, "utf8");
  if (raw.startsWith(ENCRYPTION_MAGIC)) {
    const key = resolveBackupKey(true)!;
    raw = decryptBackupText(raw, key);
  }
  const parsed = JSON.parse(raw) as { meta?: { restoreOrder?: string[] }; tables?: Record<string, Record<string, unknown>[]> };
  const tables: Record<string, Record<string, unknown>[]> = parsed.tables || {};

  const pool = new Pool({ connectionString: urlStr, max: 2 });
  const client = await pool.connect();

  try {
    console.log(`Restoring data from ${path.basename(filePath)}...`);
    await client.query("BEGIN");

    const fkRes = await client.query<{ child: string; parent: string }>(
      `SELECT tc.table_name AS child, ccu.table_name AS parent
       FROM information_schema.table_constraints AS tc
       JOIN information_schema.constraint_column_usage AS ccu
         ON ccu.constraint_name = tc.constraint_name
        AND ccu.table_schema = tc.table_schema
       WHERE tc.constraint_type = 'FOREIGN KEY'
         AND tc.table_schema = 'public'`,
    );

    const restoreOrder =
      parsed.meta?.restoreOrder && parsed.meta.restoreOrder.length > 0
        ? parsed.meta.restoreOrder
        : sortTablesByDependencies(Object.keys(tables), fkRes.rows);

    function assertSafeRestoreIdentifier(name: string): string {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
        throw new Error(`Unsafe SQL identifier in snapshot restore: ${name}`);
      }
      return name;
    }

    for (const rawTable of restoreOrder) {
      const rows = tables[rawTable];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const table = assertSafeRestoreIdentifier(rawTable);
      for (const row of rows) {
        const cols = Object.keys(row).map(assertSafeRestoreIdentifier);
        const colNames = cols.map((c) => `"${c}"`).join(", ");
        const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ");
        const values = cols.map((c) => row[c]);
        await client.query(
          `INSERT INTO "${table}" (${colNames}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
          values,
        );
      }
    }

    await client.query("COMMIT");
    console.log("Restore completed successfully in FK dependency order.");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Restore failed, transaction rolled back:", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("Error: DATABASE_URL environment variable is missing.");
    process.exit(1);
  }

  const backupsDir = path.resolve(process.cwd(), "backups");
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }

  const args = process.argv.slice(2);
  const restoreIndex = args.indexOf("--restore");

  if (restoreIndex !== -1) {
    const fileToRestore = args[restoreIndex + 1];
    if (!fileToRestore) {
      console.error("Please provide the backup file path to restore: --restore <path>");
      process.exit(1);
    }
    await restoreJsonSnapshot(path.resolve(process.cwd(), fileToRestore), connectionString);
    return;
  }

  const encKey = resolveBackupKey(false);
  if (!encKey) {
    console.warn("Warning: BACKUP_ENCRYPTION_KEY unset in development; saving unencrypted dev snapshot.");
  }

  const dumpResult = await performNativeDump(connectionString, backupsDir, encKey);
  if (dumpResult) {
    console.log(`Native pg_dump backup completed: ${dumpResult}`);
    return;
  }

  const snapshotResult = await performJsonSnapshot(connectionString, backupsDir, encKey);
  console.log(`Snapshot backup completed: ${snapshotResult}`);
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]).endsWith("backup-database.ts");
if (isEntrypoint) {
  main().catch((err) => {
    console.error("Fatal backup error:", err);
    process.exit(1);
  });
}
