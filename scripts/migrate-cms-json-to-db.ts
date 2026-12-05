import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../generated/prisma/client";
import { defaultContent } from "../src/lib/cms-content-shared";
import {
  defaultHomeContent,
  defaultProfessionalHomeContent,
} from "../src/lib/home-cms-shared";
import { marketingDefaults, marketingPageIds } from "../src/lib/marketing-cms-shared";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run CMS migration.");
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const force = process.argv.includes("--force");

async function readJsonSafe<T>(relativePath: string): Promise<T | null> {
  try {
    const raw = await readFile(path.resolve(process.cwd(), relativePath), "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

type UpsertPageArgs = {
  slug: string;
  title: string;
  content: string;
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  isCustom: boolean;
  payload: Record<string, unknown>;
  pageTextsSnapshot?: Record<string, string>;
};

async function upsertCmsPage(args: UpsertPageArgs) {
  const now = new Date();
  const existing = await db.cmsPage.findUnique({
    where: { slug: args.slug },
    select: { id: true, payload: true },
  });

  if (existing && existing.payload && !force) {
    console.info(`[skip] cms_pages "${args.slug}" already has DB payload (pass --force to overwrite)`);
    return;
  }

  const serialized = JSON.stringify(args.payload);
  const saved = await db.cmsPage.upsert({
    where: { slug: args.slug },
    update: {
      title: args.title,
      content: args.content,
      metaTitle: args.metaTitle,
      metaDescription: args.metaDescription,
      keywords: args.keywords,
      pageKey: args.slug,
      isCustom: args.isCustom,
      sections: serialized,
      payload: args.payload as Prisma.InputJsonValue,
      status: "PUBLISHED",
      updatedAt: now,
    },
    create: {
      slug: args.slug,
      title: args.title,
      content: args.content,
      metaTitle: args.metaTitle,
      metaDescription: args.metaDescription,
      keywords: args.keywords,
      pageKey: args.slug,
      isCustom: args.isCustom,
      sections: serialized,
      payload: args.payload as Prisma.InputJsonValue,
      status: "PUBLISHED",
      createdAt: now,
      updatedAt: now,
    },
    select: { id: true },
  });

  const versionCount = await db.cmsPageVersion.count({ where: { pageId: saved.id } });
  if (versionCount === 0 || force) {
    const maxVersion = await db.cmsPageVersion.aggregate({
      where: { pageId: saved.id },
      _max: { versionNo: true },
    });
    const nextVersion = (maxVersion._max.versionNo ?? 0) + 1;
    const snap = {
      title: args.title,
      metaTitle: args.metaTitle,
      metaDescription: args.metaDescription,
      keywords: args.keywords,
      data: args.payload,
      ...(args.pageTextsSnapshot ? { pageTexts: args.pageTextsSnapshot } : {}),
    };
    await db.cmsPageVersion.create({
      data: {
        pageId: saved.id,
        versionNo: nextVersion,
        content: JSON.stringify(snap),
        payload: snap as Prisma.InputJsonValue,
        createdAt: now,
      },
    });
  }

  console.info(`[migrated] cms_pages "${args.slug}" (isCustom=${args.isCustom})`);
}

async function main() {
  const pageTextsJson =
    (await readJsonSafe<Record<string, Record<string, string>>>("data/cms-page-texts.json")) ?? {};

  // 1. Page text overrides -> page_text_overrides
  let textCount = 0;
  const now = new Date();
  for (const [pagePath, entries] of Object.entries(pageTextsJson)) {
    if (!entries || typeof entries !== "object") continue;
    for (const [elementKey, text] of Object.entries(entries)) {
      if (typeof text !== "string") continue;
      if (force) {
        await db.pageTextOverride.upsert({
          where: { pagePath_elementKey: { pagePath, elementKey } },
          create: { pagePath, elementKey, text, updatedAt: now },
          update: { text, updatedAt: now },
        });
      } else {
        await db.pageTextOverride.upsert({
          where: { pagePath_elementKey: { pagePath, elementKey } },
          create: { pagePath, elementKey, text, updatedAt: now },
          update: {},
        });
      }
      textCount += 1;
    }
  }
  console.info(`[migrated] page_text_overrides entries processed: ${textCount}`);

  // 2. Home page -> cms_pages ("home")
  const homeJson = await readJsonSafe<Record<string, unknown>>("data/cms-home.json");
  const homePayload = {
    ...defaultHomeContent,
    ...(homeJson ?? {}),
    hero: {
      ...defaultHomeContent.hero,
      ...((homeJson?.hero as Record<string, unknown> | undefined) ?? {}),
    },
  };
  await upsertCmsPage({
    slug: "home",
    title: "Home",
    content: String(homePayload.hero.description ?? ""),
    metaTitle: "Klick-Pro | Verified Professional Marketplace & Milestone Escrow",
    metaDescription:
      "Connect with verified service professionals for residential, commercial, and industrial projects with milestone escrow protection.",
    keywords: "local services, verified professionals, escrow, home repair, commercial contractors",
    isCustom: false,
    payload: homePayload as Record<string, unknown>,
  });

  // 3. Professional Home -> cms_pages ("professional-home")
  const proHomeJson = await readJsonSafe<Record<string, unknown>>(
    "data/cms-professional-home.json",
  );
  const proHomePayload = {
    ...defaultProfessionalHomeContent,
    ...(proHomeJson ?? {}),
    hero: {
      ...defaultProfessionalHomeContent.hero,
      ...((proHomeJson?.hero as Record<string, unknown> | undefined) ?? {}),
    },
  };
  await upsertCmsPage({
    slug: "professional-home",
    title: "Professional Home",
    content: String(proHomePayload.hero.description ?? ""),
    metaTitle: "Professional Workspace Home | Klick-Pro",
    metaDescription:
      "Discover open client requirements, submit quotes, track ongoing projects, and manage your earnings with zero platform deductions.",
    keywords: "klick-pro, professional home, find jobs, milestone escrow",
    isCustom: false,
    payload: proHomePayload as Record<string, unknown>,
    pageTextsSnapshot: pageTextsJson["professional-home"],
  });

  // 4. Guest Home -> cms_pages ("guest-home")
  const guestTexts = pageTextsJson["guest-home"] ?? {};
  await upsertCmsPage({
    slug: "guest-home",
    title: "Pre-Login Home",
    content:
      guestTexts["hero.description"] ||
      "Hire vetted specialists for home, commercial, or industrial work — or grow your service business with serious client projects, milestone escrow safety, and zero platform commission.",
    metaTitle:
      guestTexts["__seo.metaTitle"] || "Klick-Pro — Trusted Marketplace for Clients & Professionals",
    metaDescription:
      guestTexts["__seo.metaDescription"] ||
      "Log in or register on Klick-Pro to hire vetted specialists or win quality work with milestone escrow safety.",
    keywords:
      guestTexts["__seo.keywords"] ||
      "klick-pro, hire professionals, offer services, milestone escrow, zero commission",
    isCustom: false,
    payload: { pageTexts: guestTexts },
    pageTextsSnapshot: guestTexts,
  });

  // 5. About Us -> cms_pages ("about")
  const aboutJson = await readJsonSafe<Record<string, unknown>>("data/cms-content.json");
  const aboutPayload = {
    ...defaultContent,
    ...(aboutJson ?? {}),
    hero: {
      ...defaultContent.hero,
      ...((aboutJson?.hero as Record<string, unknown> | undefined) ?? {}),
    },
  };
  await upsertCmsPage({
    slug: "about",
    title: "About Us",
    content: String(aboutPayload.hero.description ?? ""),
    metaTitle: "About Klick-Pro | Mission, Values & Platform Verification",
    metaDescription:
      "Learn how Klick-Pro protects clients and professionals with verified identities and escrow safeguards.",
    keywords: "about klick-pro, trust, escrow, service guarantee, verified contractors",
    isCustom: false,
    payload: aboutPayload as Record<string, unknown>,
    pageTextsSnapshot: pageTextsJson["about"],
  });

  // 6. Marketing pages -> cms_pages
  const marketingJson =
    (await readJsonSafe<Record<string, Record<string, unknown>>>("data/cms-marketing.json")) ?? {};
  for (const slug of marketingPageIds) {
    if (slug === "about" || slug === "professional-home") continue;
    const def = marketingDefaults[slug];
    const fromFile = marketingJson[slug];
    const merged = fromFile
      ? {
          ...def,
          ...fromFile,
          hero: {
            ...def.hero,
            ...((fromFile.hero as Record<string, unknown> | undefined) ?? {}),
          },
        }
      : def;
    const title = slug
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");

    await upsertCmsPage({
      slug,
      title,
      content: String(merged.hero.description ?? ""),
      metaTitle: `${title} | Klick-Pro Verified Marketplace`,
      metaDescription: String(merged.hero.description ?? ""),
      keywords: `klick-pro, ${slug}, verified professionals, escrow`,
      isCustom: false,
      payload: merged as Record<string, unknown>,
      pageTextsSnapshot: pageTextsJson[slug],
    });
  }

  // 7. Custom pages -> cms_pages (is_custom = true)
  const customJson =
    (await readJsonSafe<Record<string, Record<string, unknown>>>("data/cms-custom-pages.json")) ??
    {};
  for (const [slug, page] of Object.entries(customJson)) {
    if (!page || typeof page !== "object") continue;
    const title = typeof page.title === "string" && page.title ? page.title : slug;
    const hero = (page.hero as Record<string, unknown> | undefined) ?? {
      eyebrow: "PAGE HIGHLIGHT",
      title,
      description: "",
    };
    const seo = (page.seo as Record<string, string> | undefined) ?? {};
    await upsertCmsPage({
      slug,
      title,
      content: typeof hero.description === "string" ? hero.description : "",
      metaTitle: seo.metaTitle || `${title} | Klick-Pro`,
      metaDescription: seo.metaDescription || "",
      keywords: seo.keywords || "",
      isCustom: true,
      payload: {
        hero,
        boxesSection: page.boxesSection,
        boxes: Array.isArray(page.boxes) ? page.boxes : [],
        sections: Array.isArray(page.sections) ? page.sections : [],
      },
    });
  }

  console.info("cms.json_to_db.completed");
}

main()
  .catch((err) => {
    console.error("cms.json_to_db.failed", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
