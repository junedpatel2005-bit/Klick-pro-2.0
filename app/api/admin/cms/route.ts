import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-auth";
import { listCmsPageVersions, restoreCmsPageVersion } from "@/lib/cms-db";
import {
  getAllCmsPages,
  getCmsPage,
  saveCmsPage,
  createCustomCmsPage,
  deleteCustomCmsPage,
  normalizeSlug,
  type CmsPageData,
} from "@/lib/cms-unified";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function revalidateCmsPaths(slug: string) {
  try {
    revalidatePath(slug === "home" || slug === "guest-home" ? "/" : `/${slug}`);
    revalidatePath(`/p/${slug}`);
  } catch {
    // ignore revalidation errors in non-Next contexts
  }
}

export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  try {
    const url = new URL(request.url);
    const action = url.searchParams.get("action");
    const page = url.searchParams.get("page");

    if (action === "list") {
      const pages = await getAllCmsPages();
      return NextResponse.json({ pages });
    }

    if (action === "versions") {
      const slug = normalizeSlug(page || "home");
      const versions = await listCmsPageVersions(slug);
      return NextResponse.json({ slug, versions });
    }

    const pageData = await getCmsPage(page || "home");
    return NextResponse.json(pageData);
  } catch (err) {
    console.error("Failed to load CMS content:", err);
    return NextResponse.json({ error: "Unable to read CMS content." }, { status: 500 });
  }
}

function normalizeCmsPayloadBody(body: Record<string, unknown>): CmsPageData | null {
  if (
    ("slug" in body && "hero" in body && "boxes" in body) ||
    ("slug" in body && "homeContent" in body) ||
    ("slug" in body && "pageTexts" in body) ||
    ("slug" in body && "hero" in body)
  ) {
    const pageData = { ...(body as unknown as CmsPageData) };
    if (!pageData.boxes) pageData.boxes = [];
    if (!pageData.hero) {
      pageData.hero = { eyebrow: "", title: "", description: "" };
    }
    return pageData;
  }

  if ("hero" in body && ("cards" in body || "sectionOrder" in body)) {
    const hero = body.hero as Record<string, string>;
    return {
      slug: typeof body.slug === "string" ? body.slug : "about",
      title: typeof body.title === "string" ? body.title : "About Us",
      hero: {
        eyebrow: hero?.eyebrow || hero?.label || "",
        title: hero?.title || "",
        description: hero?.description || "",
      },
      boxes: Array.isArray(body.cards) ? (body.cards as CmsPageData["boxes"]) : [],
    };
  }

  if ("page" in body && "content" in body) {
    const rawPage = String(body.page);
    const content = body.content as Record<string, unknown>;
    return {
      slug: rawPage,
      title: rawPage.charAt(0).toUpperCase() + rawPage.slice(1).replace(/-/g, " "),
      hero: {
        eyebrow:
          (content.hero as Record<string, string>)?.eyebrow ||
          (content.hero as Record<string, string>)?.label ||
          "",
        title: (content.hero as Record<string, string>)?.title || "",
        description: (content.hero as Record<string, string>)?.description || "",
        primaryCta: (content.hero as Record<string, string>)?.primaryCta,
        secondaryCta: (content.hero as Record<string, string>)?.secondaryCta,
      },
      boxes: Array.isArray(content.features)
        ? (content.features as CmsPageData["boxes"])
        : Array.isArray(content.items)
          ? (content.items as CmsPageData["boxes"])
          : Array.isArray(content.cards)
            ? (content.cards as CmsPageData["boxes"])
            : [],
    };
  }

  return null;
}

export async function PUT(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const admin = auth.session;

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid CMS content payload." }, { status: 400 });
    }

    const pageData = normalizeCmsPayloadBody(body);
    if (!pageData) {
      return NextResponse.json({ error: "Unrecognized CMS payload structure." }, { status: 400 });
    }

    await saveCmsPage(pageData, admin.userId);
    const slug = normalizeSlug(pageData.slug);
    revalidateCmsPaths(slug);
    const saved = await getCmsPage(slug).catch(() => null);
    return NextResponse.json({ success: true, page: pageData.slug, data: saved });
  } catch (err) {
    console.error("Failed to save CMS content:", err);
    return NextResponse.json({ error: "Unable to save CMS content." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const admin = auth.session;

  try {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      title?: string;
      slug?: string;
      versionNo?: number;
      pages?: Array<Record<string, unknown>>;
    } | null;

    if (body?.action === "save-all") {
      const submittedPages = Array.isArray(body.pages) ? body.pages : [];
      let savedCount = 0;

      for (const rawItem of submittedPages) {
        if (!rawItem || typeof rawItem !== "object") continue;
        const pageData = normalizeCmsPayloadBody(rawItem);
        if (!pageData) continue;
        await saveCmsPage(pageData, admin.userId);
        revalidateCmsPaths(normalizeSlug(pageData.slug));
        savedCount += 1;
      }

      const allPages = await getAllCmsPages();
      for (const pageSummary of allPages) {
        revalidateCmsPaths(normalizeSlug(pageSummary.slug));
      }

      return NextResponse.json({
        success: true,
        savedCount,
        revalidatedCount: allPages.length,
      });
    }

    if (body?.action === "restore") {
      if (!body.slug || !Number.isInteger(body.versionNo) || Number(body.versionNo) < 1) {
        return NextResponse.json(
          { error: "Valid page slug and versionNo are required." },
          { status: 400 },
        );
      }
      const cleanSlug = normalizeSlug(body.slug);
      await restoreCmsPageVersion(cleanSlug, Number(body.versionNo), admin.userId);
      revalidateCmsPaths(cleanSlug);
      return NextResponse.json({ success: true, slug: cleanSlug, restoredVersion: body.versionNo });
    }

    if (!body?.title || !body?.slug) {
      return NextResponse.json({ error: "Title and slug are required." }, { status: 400 });
    }

    const created = await createCustomCmsPage(body.title, body.slug, admin.userId);
    revalidateCmsPaths(created.slug);
    return NextResponse.json({ success: true, page: created });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unable to process CMS request.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const admin = auth.session;

  try {
    const url = new URL(request.url);
    const slug = url.searchParams.get("slug");
    if (!slug) {
      return NextResponse.json({ error: "Slug is required." }, { status: 400 });
    }

    await deleteCustomCmsPage(slug, admin.userId);
    revalidateCmsPaths(normalizeSlug(slug));
    return NextResponse.json({ success: true, slug });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unable to delete page.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
