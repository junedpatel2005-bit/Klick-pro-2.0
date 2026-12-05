import "server-only";
import { db } from "@/lib/db";

/**
 * Loads saved full-page text overrides for a given CMS page slug from PostgreSQL.
 */
export async function readPageTexts(pagePath: string): Promise<Record<string, string>> {
  const base: Record<string, string> = {};

  try {
    const rows = await db.pageTextOverride.findMany({
      where: { pagePath },
      select: { elementKey: true, text: true },
    });
    for (const row of rows) {
      base[row.elementKey] = row.text;
    }
  } catch (err) {
    console.warn(`[CMS] Failed to read page_text_overrides for "${pagePath}":`, err);
  }

  return base;
}

/**
 * Atomically syncs full-page text overrides for a given CMS page slug in PostgreSQL
 * (deletes removed keys and upserts all current entries).
 */
export async function writePageTexts(
  pagePath: string,
  texts: Record<string, string>,
): Promise<void> {
  const cleanTexts: Record<string, string> = {};
  for (const [key, val] of Object.entries(texts)) {
    if (typeof val === "string") {
      cleanTexts[key] = val;
    }
  }

  const entries = Object.entries(cleanTexts);
  const keys = entries.map(([elementKey]) => elementKey);
  const now = new Date();

  await db.$transaction(async (tx) => {
    await tx.pageTextOverride.deleteMany({
      where:
        keys.length > 0
          ? { pagePath, elementKey: { notIn: keys } }
          : { pagePath },
    });

    for (const [elementKey, text] of entries) {
      await tx.pageTextOverride.upsert({
        where: {
          pagePath_elementKey: { pagePath, elementKey },
        },
        create: { pagePath, elementKey, text, updatedAt: now },
        update: { text, updatedAt: now },
      });
    }
  });
}
