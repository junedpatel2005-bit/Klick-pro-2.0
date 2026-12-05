import "server-only";

import { Prisma } from "@generated/prisma/client";
import { db } from "@/lib/db";

export type CmsStoredRecord = {
  id: number;
  slug: string;
  title: string;
  content: string;
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  pageKey: string;
  isCustom: boolean;
  payload: Record<string, unknown> | null;
  updatedAt: Date;
};

export type SaveCmsRecordInput = {
  slug: string;
  title: string;
  content?: string;
  metaTitle?: string;
  metaDescription?: string;
  keywords?: string;
  pageKey?: string;
  isCustom?: boolean;
  payload: Record<string, unknown>;
  pageTextsSnapshot?: Record<string, string>;
  updatedBy?: number | null;
};

export type CmsVersionSummary = {
  id: number;
  versionNo: number;
  createdBy: number | null;
  createdAt: string;
  title: string | null;
};

function parsePayloadObject(rawPayload: Prisma.JsonValue | null, rawSections: string): Record<string, unknown> | null {
  if (rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)) {
    return rawPayload as Record<string, unknown>;
  }
  if (rawSections && rawSections.trim() && rawSections.trim() !== "{}") {
    try {
      const parsed: unknown = JSON.parse(rawSections);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Fetches a single CMS page record from PostgreSQL by normalized slug.
 */
export async function getCmsPageRecord(slug: string): Promise<CmsStoredRecord | null> {
  try {
    const row = await db.cmsPage.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        title: true,
        content: true,
        metaTitle: true,
        metaDescription: true,
        keywords: true,
        pageKey: true,
        isCustom: true,
        payload: true,
        sections: true,
        updatedAt: true,
      },
    });
    if (!row) return null;
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      content: row.content,
      metaTitle: row.metaTitle,
      metaDescription: row.metaDescription,
      keywords: row.keywords,
      pageKey: row.pageKey,
      isCustom: row.isCustom,
      payload: parsePayloadObject(row.payload, row.sections),
      updatedAt: row.updatedAt,
    };
  } catch (error) {
    console.warn(`[CMS-DB] Failed to read cms_pages for "${slug}":`, error);
    return null;
  }
}

/**
 * Atomically upserts a CMS page, snapshots a new CmsPageVersion, and records an AuditLog entry.
 */
export async function saveCmsPageRecord(input: SaveCmsRecordInput): Promise<CmsStoredRecord> {
  const now = new Date();
  const serializedPayload = JSON.stringify(input.payload);
  const versionPayload: Record<string, unknown> = {
    title: input.title,
    metaTitle: input.metaTitle ?? "",
    metaDescription: input.metaDescription ?? "",
    keywords: input.keywords ?? "",
    data: input.payload,
    ...(input.pageTextsSnapshot ? { pageTexts: input.pageTextsSnapshot } : {}),
  };

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.cmsPage.findUnique({
      where: { slug: input.slug },
      select: { id: true, isCustom: true, pageKey: true, title: true },
    });

    const isCustom = input.isCustom ?? existing?.isCustom ?? false;
    const pageKey = input.pageKey ?? existing?.pageKey ?? input.slug;

    const saved = await tx.cmsPage.upsert({
      where: { slug: input.slug },
      update: {
        title: input.title,
        content: input.content ?? "",
        metaTitle: input.metaTitle ?? "",
        metaDescription: input.metaDescription ?? "",
        keywords: input.keywords ?? "",
        pageKey,
        isCustom,
        sections: serializedPayload,
        payload: input.payload as Prisma.InputJsonValue,
        status: "PUBLISHED",
        updatedBy: input.updatedBy ?? null,
        updatedAt: now,
      },
      create: {
        slug: input.slug,
        title: input.title,
        content: input.content ?? "",
        metaTitle: input.metaTitle ?? "",
        metaDescription: input.metaDescription ?? "",
        keywords: input.keywords ?? "",
        pageKey,
        isCustom,
        sections: serializedPayload,
        payload: input.payload as Prisma.InputJsonValue,
        status: "PUBLISHED",
        updatedBy: input.updatedBy ?? null,
        createdAt: now,
        updatedAt: now,
      },
      select: {
        id: true,
        slug: true,
        title: true,
        content: true,
        metaTitle: true,
        metaDescription: true,
        keywords: true,
        pageKey: true,
        isCustom: true,
        payload: true,
        sections: true,
        updatedAt: true,
      },
    });

    const latestVersion = await tx.cmsPageVersion.aggregate({
      where: { pageId: saved.id },
      _max: { versionNo: true },
    });
    const nextVersionNo = (latestVersion._max.versionNo ?? 0) + 1;

    await tx.cmsPageVersion.create({
      data: {
        pageId: saved.id,
        versionNo: nextVersionNo,
        content: JSON.stringify(versionPayload),
        payload: versionPayload as Prisma.InputJsonValue,
        createdBy: input.updatedBy ?? null,
        createdAt: now,
      },
    });

    await tx.auditLog.create({
      data: {
        action: "cms.page.updated",
        actorId: input.updatedBy ?? undefined,
        entityType: "CmsPage",
        entityId: input.slug,
        metadata: {
          versionNo: nextVersionNo,
          isCustom,
        },
      },
    });

    return saved;
  });

  return {
    id: result.id,
    slug: result.slug,
    title: result.title,
    content: result.content,
    metaTitle: result.metaTitle,
    metaDescription: result.metaDescription,
    keywords: result.keywords,
    pageKey: result.pageKey,
    isCustom: result.isCustom,
    payload: parsePayloadObject(result.payload, result.sections),
    updatedAt: result.updatedAt,
  };
}

/**
 * Lists all custom CMS pages stored in PostgreSQL.
 */
export async function listCustomCmsPages(): Promise<Array<{ slug: string; title: string }>> {
  try {
    return await db.cmsPage.findMany({
      where: { isCustom: true },
      orderBy: { createdAt: "asc" },
      select: { slug: true, title: true },
    });
  } catch (error) {
    console.warn("[CMS-DB] Failed to list custom cms_pages:", error);
    return [];
  }
}

/**
 * Deletes a custom CMS page, its versions (via cascade), and its page_text_overrides.
 */
export async function deleteCustomCmsPageRecord(slug: string, actorId?: number | null): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.cmsPage.deleteMany({
      where: { slug, isCustom: true },
    });
    await tx.pageTextOverride.deleteMany({
      where: { pagePath: slug },
    });
    await tx.auditLog.create({
      data: {
        action: "cms.page.deleted",
        actorId: actorId ?? undefined,
        entityType: "CmsPage",
        entityId: slug,
      },
    });
  });
}

/**
 * Lists recent saved revision snapshots for a CMS page slug.
 */
export async function listCmsPageVersions(slug: string, limit = 25): Promise<CmsVersionSummary[]> {
  const page = await db.cmsPage.findUnique({
    where: { slug },
    select: { id: true },
  });
  if (!page) return [];

  const versions = await db.cmsPageVersion.findMany({
    where: { pageId: page.id },
    orderBy: { versionNo: "desc" },
    take: limit,
    select: {
      id: true,
      versionNo: true,
      createdBy: true,
      createdAt: true,
      payload: true,
    },
  });

  return versions.map((v) => {
    const snap =
      v.payload && typeof v.payload === "object" && !Array.isArray(v.payload)
        ? (v.payload as Record<string, unknown>)
        : null;
    return {
      id: v.id,
      versionNo: v.versionNo,
      createdBy: v.createdBy,
      createdAt: v.createdAt.toISOString(),
      title: typeof snap?.title === "string" ? snap.title : null,
    };
  });
}

/**
 * Restores a CMS page (and any snapshotted page_text_overrides) to a specific versionNo.
 */
export async function restoreCmsPageVersion(
  slug: string,
  versionNo: number,
  adminUserId?: number | null,
): Promise<CmsStoredRecord> {
  const now = new Date();
  const saved = await db.$transaction(async (tx) => {
    const page = await tx.cmsPage.findUnique({
      where: { slug },
      select: { id: true, title: true, isCustom: true, pageKey: true },
    });
    if (!page) {
      throw new Error(`CMS page "${slug}" not found.`);
    }

    const version = await tx.cmsPageVersion.findUnique({
      where: { pageId_versionNo: { pageId: page.id, versionNo } },
    });
    if (!version) {
      throw new Error(`Version ${versionNo} not found for "${slug}".`);
    }

    let snapshot: Record<string, unknown> = {};
    if (version.payload && typeof version.payload === "object" && !Array.isArray(version.payload)) {
      snapshot = version.payload as Record<string, unknown>;
    } else if (version.content) {
      snapshot = JSON.parse(version.content) as Record<string, unknown>;
    }

    const restoredData =
      snapshot.data && typeof snapshot.data === "object" && !Array.isArray(snapshot.data)
        ? (snapshot.data as Record<string, unknown>)
        : snapshot;

    const restoredTitle = typeof snapshot.title === "string" && snapshot.title ? snapshot.title : page.title;
    const restoredMetaTitle = typeof snapshot.metaTitle === "string" ? snapshot.metaTitle : "";
    const restoredMetaDescription =
      typeof snapshot.metaDescription === "string" ? snapshot.metaDescription : "";
    const restoredKeywords = typeof snapshot.keywords === "string" ? snapshot.keywords : "";

    const updated = await tx.cmsPage.update({
      where: { id: page.id },
      data: {
        title: restoredTitle,
        metaTitle: restoredMetaTitle,
        metaDescription: restoredMetaDescription,
        keywords: restoredKeywords,
        sections: JSON.stringify(restoredData),
        payload: restoredData as Prisma.InputJsonValue,
        updatedBy: adminUserId ?? null,
        updatedAt: now,
      },
      select: {
        id: true,
        slug: true,
        title: true,
        content: true,
        metaTitle: true,
        metaDescription: true,
        keywords: true,
        pageKey: true,
        isCustom: true,
        payload: true,
        sections: true,
        updatedAt: true,
      },
    });

    if (snapshot.pageTexts && typeof snapshot.pageTexts === "object" && !Array.isArray(snapshot.pageTexts)) {
      const texts = snapshot.pageTexts as Record<string, unknown>;
      const entries = Object.entries(texts).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      );
      const keys = entries.map(([k]) => k);
      await tx.pageTextOverride.deleteMany({
        where: keys.length > 0 ? { pagePath: slug, elementKey: { notIn: keys } } : { pagePath: slug },
      });
      for (const [elementKey, text] of entries) {
        await tx.pageTextOverride.upsert({
          where: { pagePath_elementKey: { pagePath: slug, elementKey } },
          create: { pagePath: slug, elementKey, text, updatedAt: now },
          update: { text, updatedAt: now },
        });
      }
    }

    const latestVersion = await tx.cmsPageVersion.aggregate({
      where: { pageId: page.id },
      _max: { versionNo: true },
    });
    const nextVersionNo = (latestVersion._max.versionNo ?? 0) + 1;

    await tx.cmsPageVersion.create({
      data: {
        pageId: page.id,
        versionNo: nextVersionNo,
        content: JSON.stringify(snapshot),
        payload: snapshot as Prisma.InputJsonValue,
        createdBy: adminUserId ?? null,
        createdAt: now,
      },
    });

    await tx.auditLog.create({
      data: {
        action: "cms.page.restored",
        actorId: adminUserId ?? undefined,
        entityType: "CmsPage",
        entityId: slug,
        metadata: {
          restoredFromVersion: versionNo,
          newVersionNo: nextVersionNo,
        },
      },
    });

    return updated;
  });

  return {
    id: saved.id,
    slug: saved.slug,
    title: saved.title,
    content: saved.content,
    metaTitle: saved.metaTitle,
    metaDescription: saved.metaDescription,
    keywords: saved.keywords,
    pageKey: saved.pageKey,
    isCustom: saved.isCustom,
    payload: parsePayloadObject(saved.payload, saved.sections),
    updatedAt: saved.updatedAt,
  };
}
