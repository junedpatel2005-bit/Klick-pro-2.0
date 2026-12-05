import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { sessionCookie, verifySession } from "@/lib/auth";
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

async function requireAdmin(): Promise<{ userId: number } | null> {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return null;
  try {
    const session = await verifySession(token);
    return session.role === "ADMIN" ? { userId: session.userId } : null;
  } catch {
    return null;
  }
}

function revalidateCmsPaths(slug: string) {
  try {
    revalidatePath(slug === "home" || slug === "guest-home" ? "/" : `/${slug}`);
    revalidatePath(`/p/${slug}`);
  } catch {
    // ignore revalidation errors in non-Next contexts
  }
}

export async function GET(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Administrator access required." }, { status: 401 });
  }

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

export async function PUT(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Administrator access required." }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid CMS content payload." }, { status: 400 });
    }

    // Support both direct CmsPageData or legacy { page, content } payload
    let pageData: CmsPageData;

    if (
      ("slug" in body && "hero" in body && "boxes" in body) ||
      ("slug" in body && "homeContent" in body) ||
      ("slug" in body && "pageTexts" in body)
    ) {
      pageData = body as unknown as CmsPageData;
      if (!pageData.boxes) pageData.boxes = [];
      if (!pageData.hero) {
        pageData.hero = { eyebrow: "", title: "", description: "" };
      }
    } else if ("page" in body && "content" in body) {
      const rawPage = String(body.page);
      const content = body.content as Record<string, unknown>;
      pageData = {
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
    } else {
      return NextResponse.json({ error: "Unrecognized CMS payload structure." }, { status: 400 });
    }

    await saveCmsPage(pageData, admin.userId);
    revalidateCmsPaths(normalizeSlug(pageData.slug));
    return NextResponse.json({ success: true, page: pageData.slug });
  } catch (err) {
    console.error("Failed to save CMS content:", err);
    return NextResponse.json({ error: "Unable to save CMS content." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Administrator access required." }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      title?: string;
      slug?: string;
      versionNo?: number;
    } | null;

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
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Administrator access required." }, { status: 401 });
  }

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
