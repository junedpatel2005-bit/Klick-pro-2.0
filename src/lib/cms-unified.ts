import "server-only";

import {
  deleteCustomCmsPageRecord,
  getCmsPageRecord,
  listCustomCmsPages,
  saveCmsPageRecord,
} from "@/lib/cms-db";
import { readCmsContent, writeCmsContent, defaultContent as defaultAbout } from "@/lib/cms-file";
import {
  readHomeContent,
  writeHomeContent,
  readProfessionalHomeContent,
  writeProfessionalHomeContent,
  type HomeContent,
  type HomeFeature,
} from "@/lib/home-cms-file";
import {
  marketingPageIds,
  readMarketingContent,
  writeMarketingContent,
  marketingDefaults,
  type MarketingPageId,
} from "@/lib/marketing-cms";
import { readPageTexts, writePageTexts } from "@/lib/cms-page-texts";

export type CmsBox = {
  id: string;
  title: string;
  description: string;
  icon: string;
  badge?: string;
  link?: string;
  buttonText?: string;
  buttonLink?: string;
};

export type CmsSection = {
  id: string;
  title?: string;
  subtitle?: string;
  type?: "boxes" | "text" | "banner" | "faq";
  boxes?: CmsBox[];
  content?: string;
};

export type CmsPageData = {
  slug: string;
  title: string;
  isCustom?: boolean;
  hero: {
    eyebrow: string;
    title: string;
    description: string;
    primaryCta?: string;
    primaryCtaLink?: string;
    secondaryCta?: string;
    secondaryCtaLink?: string;
  };
  boxesSection?: {
    title?: string;
    subtitle?: string;
  };
  boxes: CmsBox[];
  sections?: CmsSection[];
  homeContent?: HomeContent;
  pageTexts?: Record<string, string>;
  cta?: {
    title?: string;
    primaryBtn?: string;
    primaryLink?: string;
    secondaryBtn?: string;
    secondaryLink?: string;
  };
  seo?: {
    metaTitle?: string;
    metaDescription?: string;
    keywords?: string;
  };
  updatedAt?: string;
};

export type CmsPageSummary = {
  slug: string;
  title: string;
  href: string;
  isCustom: boolean;
};

export const STANDARD_CMS_PAGES: Array<{ slug: string; title: string; href: string }> = [
  { slug: "home", title: "Home", href: "/" },
  { slug: "guest-home", title: "Pre-Login Home", href: "/" },
  { slug: "about", title: "About Us", href: "/about" },
  { slug: "how-it-works", title: "How It Works", href: "/how-it-works" },
  { slug: "services", title: "Services", href: "/services" },
  { slug: "for-clients", title: "For Clients", href: "/for-clients" },
  { slug: "for-professionals", title: "For Professionals", href: "/for-professionals" },
  { slug: "pricing", title: "Pricing", href: "/pricing" },
  { slug: "faq", title: "FAQ", href: "/faq" },
  { slug: "contact", title: "Contact", href: "/contact" },
  { slug: "professional-home", title: "Professional Home", href: "/professional-home" },
];

export function normalizeSlug(rawSlug: string): string {
  let s = rawSlug.trim().toLowerCase();
  s = s.replace(/^\/+/, "").replace(/\/+$/, "");
  s = s.replace(/\.html$/, "");
  if (!s || s === "index" || s === "home") return "home";
  return s;
}

export async function getAllCmsPages(): Promise<CmsPageSummary[]> {
  const standard: CmsPageSummary[] = STANDARD_CMS_PAGES.map((p) => ({
    ...p,
    isCustom: false,
  }));

  const dbCustomPages = await listCustomCmsPages();
  const customList: CmsPageSummary[] = [];

  for (const dbp of dbCustomPages) {
    const cleanSlug = normalizeSlug(dbp.slug);
    if (
      !standard.some((s) => s.slug === cleanSlug) &&
      !customList.some((c) => c.slug === cleanSlug)
    ) {
      customList.push({
        slug: cleanSlug,
        title: dbp.title || cleanSlug,
        href: `/p/${cleanSlug}`,
        isCustom: true,
      });
    }
  }

  return [...standard, ...customList];
}

export async function getCmsPage(slugInput: string): Promise<CmsPageData> {
  const slug = normalizeSlug(slugInput);

  // 1. HOME PAGE
  if (slug === "home") {
    const [home, dbRecord] = await Promise.all([readHomeContent(), getCmsPageRecord("home")]);
    return {
      slug: "home",
      title: "Home",
      isCustom: false,
      hero: {
        eyebrow: home.hero.eyebrow,
        title: home.hero.title,
        description: home.hero.description,
        primaryCta: home.hero.primaryCta,
        primaryCtaLink: "/services",
        secondaryCta: home.hero.secondaryCta,
        secondaryCtaLink: "/dashboard",
      },
      homeContent: home,
      boxesSection: {
        title: home.whyChooseUsSection?.title || "Platform Capabilities & Features",
        subtitle:
          home.whyChooseUsSection?.description ||
          "Everything you need to find, hire, and manage verified professionals.",
      },
      boxes: (home.features || []).map((f: HomeFeature) => ({
        id: f.id,
        title: f.title,
        description: f.description,
        icon: f.icon,
      })),
      seo: {
        metaTitle:
          dbRecord?.metaTitle || "Klick-Pro | Verified Professional Marketplace & Milestone Escrow",
        metaDescription:
          dbRecord?.metaDescription ||
          "Connect with verified service professionals for residential, commercial, and industrial projects with milestone escrow protection.",
        keywords:
          dbRecord?.keywords ||
          "local services, verified professionals, escrow, home repair, commercial contractors",
      },
      updatedAt: dbRecord?.updatedAt.toISOString() || new Date().toISOString(),
    };
  }

  // 1B. PROFESSIONAL HOME PAGE
  if (slug === "professional-home") {
    const [profHome, pageTexts, dbRecord] = await Promise.all([
      readProfessionalHomeContent(),
      readPageTexts("professional-home"),
      getCmsPageRecord("professional-home"),
    ]);
    return {
      slug: "professional-home",
      title: "Professional Home",
      isCustom: false,
      hero: {
        eyebrow: profHome.hero.eyebrow,
        title: profHome.hero.title,
        description: profHome.hero.description,
        primaryCta: profHome.hero.primaryCta,
        primaryCtaLink: "/professional/my-jobs?tab=find",
        secondaryCta: profHome.hero.secondaryCta,
        secondaryCtaLink: "/professional/dashboard",
      },
      homeContent: profHome,
      pageTexts,
      boxesSection: {
        title: profHome.whyChooseUsSection?.title || "Everything you need to grow",
        subtitle:
          profHome.whyChooseUsSection?.description ||
          "Find quality projects, get paid safely, and build a reputation clients trust.",
      },
      boxes: (profHome.features || []).map((f: HomeFeature) => ({
        id: f.id,
        title: f.title,
        description: f.description,
        icon: f.icon,
      })),
      seo: {
        metaTitle: dbRecord?.metaTitle || "Professional Workspace Home | Klick-Pro",
        metaDescription:
          dbRecord?.metaDescription ||
          "Discover open client requirements, submit quotes, track ongoing projects, and manage your earnings with 100% milestone payouts.",
        keywords:
          dbRecord?.keywords || "klick-pro, professional home, find jobs, milestone escrow",
      },
      updatedAt: dbRecord?.updatedAt.toISOString() || new Date().toISOString(),
    };
  }

  // 1C. PRE-LOGIN HOME PAGE
  if (slug === "guest-home") {
    const [pageTexts, dbRecord] = await Promise.all([
      readPageTexts("guest-home"),
      getCmsPageRecord("guest-home"),
    ]);
    const heroLabel =
      pageTexts["hero.label"] || "Verified Marketplace · Clients & Professionals";
    const heroTitle =
      pageTexts["hero.title"] ||
      "One trusted marketplace for clients and skilled professionals.";
    const heroDescription =
      pageTexts["hero.description"] ||
      "Hire vetted specialists for home, commercial, or industrial work — or grow your service business with serious client projects, milestone escrow safety, and 100% full payouts.";

    return {
      slug: "guest-home",
      title: "Pre-Login Home",
      isCustom: false,
      hero: {
        eyebrow: heroLabel,
        title: heroTitle,
        description: heroDescription,
        primaryCta: "Log in",
        primaryCtaLink: "/login",
        secondaryCta: "Register",
        secondaryCtaLink: "/signup",
      },
      pageTexts,
      boxesSection: {
        title: pageTexts["roles.title"] || "Whether You Are Hiring or Offering Services",
        subtitle:
          pageTexts["roles.desc"] ||
          "Choose your path when you register — Klick-Pro tailors your workspace, tools, and alerts based on your role.",
      },
      boxes: [],
      seo: {
        metaTitle:
          pageTexts["__seo.metaTitle"] ||
          dbRecord?.metaTitle ||
          "Klick-Pro — Trusted Marketplace for Clients & Professionals",
        metaDescription:
          pageTexts["__seo.metaDescription"] || dbRecord?.metaDescription || heroDescription,
        keywords:
          pageTexts["__seo.keywords"] ||
          dbRecord?.keywords ||
          "klick-pro, hire professionals, offer services, milestone escrow, zero commission",
      },
      updatedAt: dbRecord?.updatedAt.toISOString() || new Date().toISOString(),
    };
  }

  // 2. ABOUT US PAGE
  if (slug === "about") {
    const [about, pageTexts, dbRecord] = await Promise.all([
      readCmsContent().catch(() => defaultAbout),
      readPageTexts("about"),
      getCmsPageRecord("about"),
    ]);
    return {
      slug: "about",
      title: "About Us",
      isCustom: false,
      hero: {
        eyebrow: about.hero.label,
        title: about.hero.title,
        description: about.hero.description,
        primaryCta: "Explore Services",
        primaryCtaLink: "/services",
        secondaryCta: "Join as Professional",
        secondaryCtaLink: "/for-professionals",
      },
      boxesSection: {
        title: "Why Clients & Professionals Trust Klick-Pro",
        subtitle:
          "Built from the ground up for safety, transparent pricing, and guaranteed milestones.",
      },
      boxes: (about.cards || []).map((c) => ({
        id: c.id,
        title: c.title,
        description: c.description,
        icon: c.icon,
      })),
      pageTexts,
      seo: {
        metaTitle:
          dbRecord?.metaTitle || "About Klick-Pro | Mission, Values & Platform Verification",
        metaDescription:
          dbRecord?.metaDescription ||
          "Learn how Klick-Pro protects clients and professionals with verified identities and escrow safeguards.",
        keywords:
          dbRecord?.keywords ||
          "about klick-pro, trust, escrow, service guarantee, verified contractors",
      },
      updatedAt: about.updatedAt || dbRecord?.updatedAt.toISOString() || new Date().toISOString(),
    };
  }

  // 3. MARKETING PAGES
  if (marketingPageIds.includes(slug as MarketingPageId)) {
    const pageId = slug as MarketingPageId;
    const [m, pageTexts, dbRecord] = await Promise.all([
      readMarketingContent(pageId).catch(() => marketingDefaults[pageId]),
      readPageTexts(slug),
      getCmsPageRecord(slug),
    ]);
    const def = STANDARD_CMS_PAGES.find((p) => p.slug === slug);
    return {
      slug,
      title: def?.title || slug,
      isCustom: false,
      hero: {
        eyebrow: m.hero.label,
        title: m.hero.title,
        description: m.hero.description,
        primaryCta: "Get Started Now",
        primaryCtaLink: slug === "for-professionals" ? "/register?role=PROFESSIONAL" : "/post-job",
        secondaryCta: "Learn More",
        secondaryCtaLink: slug === "for-professionals" ? "/professional-home" : "/services",
      },
      boxesSection: {
        title: m.features?.title || "Key Features & Advantages",
        subtitle: m.features?.description || "How our verified platform works for you.",
      },
      boxes: (m.items || []).map((item) => ({
        id: item.id,
        title: item.title,
        description: item.description,
        icon: item.icon,
        buttonText: item.buttonText,
        buttonLink: item.buttonLink,
      })),
      pageTexts,
      cta: m.cta,
      seo: {
        metaTitle: dbRecord?.metaTitle || `${def?.title || slug} | Klick-Pro Verified Marketplace`,
        metaDescription: dbRecord?.metaDescription || m.hero.description,
        keywords: dbRecord?.keywords || `klick-pro, ${slug}, verified professionals, escrow`,
      },
      updatedAt: dbRecord?.updatedAt.toISOString() || new Date().toISOString(),
    };
  }

  // 4. DATABASE CUSTOM PAGES
  const dbPage = await getCmsPageRecord(slug);
  if (dbPage) {
    const parsedSections = dbPage.payload ?? {};
    const hero = (parsedSections.hero as Record<string, string>) || {
      eyebrow: "PAGE HIGHLIGHT",
      title: dbPage.title,
      description: dbPage.content || "Welcome to this page.",
    };
    const boxesSection = parsedSections.boxesSection as
      | { title?: string; subtitle?: string }
      | undefined;
    const boxes = Array.isArray(parsedSections.boxes)
      ? (parsedSections.boxes as CmsBox[])
      : [];
    const sections = Array.isArray(parsedSections.sections)
      ? (parsedSections.sections as CmsSection[])
      : undefined;

    return {
      slug: dbPage.slug,
      title: dbPage.title,
      isCustom: true,
      hero: {
        eyebrow: hero.eyebrow || "KLICK-PRO",
        title: hero.title || dbPage.title,
        description: hero.description || dbPage.content || "",
        primaryCta: hero.primaryCta || "Contact Us",
        primaryCtaLink: hero.primaryCtaLink || "/contact",
        secondaryCta: hero.secondaryCta || "Home",
        secondaryCtaLink: hero.secondaryCtaLink || "/",
      },
      boxesSection: {
        title:
          boxesSection?.title ||
          (parsedSections.boxesTitle as string) ||
          "Highlighted Features",
        subtitle:
          boxesSection?.subtitle ||
          (parsedSections.boxesSubtitle as string) ||
          "Key information and benefits.",
      },
      boxes,
      sections,
      seo: {
        metaTitle: dbPage.metaTitle || `${dbPage.title} | Klick-Pro`,
        metaDescription: dbPage.metaDescription || dbPage.content,
        keywords: dbPage.keywords || "",
      },
      updatedAt: dbPage.updatedAt.toISOString(),
    };
  }

  // Fallback default template if page doesn't exist yet
  return {
    slug,
    title: slug.charAt(0).toUpperCase() + slug.slice(1).replace(/-/g, " "),
    isCustom: true,
    hero: {
      eyebrow: "NEW PAGE",
      title: slug.charAt(0).toUpperCase() + slug.slice(1).replace(/-/g, " "),
      description: "Manage this page content directly in the CMS visual editor.",
      primaryCta: "Get Started",
      primaryCtaLink: "/post-job",
      secondaryCta: "Learn More",
      secondaryCtaLink: "/services",
    },
    boxesSection: {
      title: "Key Highlights",
      subtitle: "Customize or reorder these content boxes in the visual editor.",
    },
    boxes: [
      {
        id: "box-1",
        title: "Verified Excellence",
        description: "Background-checked professionals delivering quality workmanship.",
        icon: "shield",
      },
      {
        id: "box-2",
        title: "Milestone Escrow",
        description: "Funds are released only when deliverables are fully approved.",
        icon: "briefcase",
      },
      {
        id: "box-3",
        title: "Dedicated Support",
        description: "24/7 responsive customer support and dispute mediation.",
        icon: "users",
      },
    ],
    seo: {
      metaTitle: `${slug} | Klick-Pro`,
      metaDescription: "Verified service marketplace with milestone escrow.",
      keywords: "klick-pro, services, verified",
    },
    updatedAt: new Date().toISOString(),
  };
}

export async function saveCmsPage(
  data: CmsPageData,
  adminUserId?: number | null,
): Promise<boolean> {
  const slug = normalizeSlug(data.slug);

  // 1. HOME PAGE
  if (slug === "home") {
    const existing = await readHomeContent();
    const homePayload = data.homeContent;
    const heroEyebrow =
      data.hero?.eyebrow && data.hero.eyebrow !== existing.hero.eyebrow
        ? data.hero.eyebrow
        : homePayload?.hero?.eyebrow || data.hero?.eyebrow || existing.hero.eyebrow;
    const heroTitle =
      data.hero?.title && data.hero.title !== existing.hero.title
        ? data.hero.title
        : homePayload?.hero?.title || data.hero?.title || existing.hero.title;
    const heroDescription =
      data.hero?.description && data.hero.description !== existing.hero.description
        ? data.hero.description
        : homePayload?.hero?.description || data.hero?.description || existing.hero.description;
    await writeHomeContent(
      {
        hero: {
          eyebrow: heroEyebrow,
          title: heroTitle,
          description: heroDescription,
          primaryCta:
            homePayload?.hero?.primaryCta || data.hero.primaryCta || existing.hero.primaryCta,
          secondaryCta:
            homePayload?.hero?.secondaryCta ||
            data.hero.secondaryCta ||
            existing.hero.secondaryCta,
        },
        heroShowcase: homePayload?.heroShowcase ?? existing.heroShowcase,
        categoriesSection: homePayload?.categoriesSection ?? existing.categoriesSection,
        whyChooseUsSection: homePayload?.whyChooseUsSection ?? existing.whyChooseUsSection,
        features:
          homePayload?.features && homePayload.features.length > 0
            ? homePayload.features
            : data.boxes && data.boxes.length > 0
              ? data.boxes.map((b) => ({
                  id: b.id,
                  title: b.title,
                  description: b.description,
                  icon: b.icon,
                }))
              : existing.features,
        featuredProsSection: homePayload?.featuredProsSection ?? existing.featuredProsSection,
        ctaDualBanner: homePayload?.ctaDualBanner ?? existing.ctaDualBanner,
      },
      {
        updatedBy: adminUserId ?? null,
        metaTitle: data.seo?.metaTitle,
        metaDescription: data.seo?.metaDescription,
        keywords: data.seo?.keywords,
      },
    );
    return true;
  }

  // 1B. PROFESSIONAL HOME PAGE
  if (slug === "professional-home") {
    if (data.pageTexts && typeof data.pageTexts === "object") {
      await writePageTexts("professional-home", data.pageTexts);
    }
    const existing = await readProfessionalHomeContent();
    const homePayload = data.homeContent;
    const proHeroEyebrow =
      data.hero?.eyebrow && data.hero.eyebrow !== existing.hero.eyebrow
        ? data.hero.eyebrow
        : homePayload?.hero?.eyebrow || data.hero?.eyebrow || existing.hero.eyebrow;
    const proHeroTitle =
      data.hero?.title && data.hero.title !== existing.hero.title
        ? data.hero.title
        : homePayload?.hero?.title || data.hero?.title || existing.hero.title;
    const proHeroDescription =
      data.hero?.description && data.hero.description !== existing.hero.description
        ? data.hero.description
        : homePayload?.hero?.description || data.hero?.description || existing.hero.description;
    await writeProfessionalHomeContent(
      {
        hero: {
          eyebrow: proHeroEyebrow,
          title: proHeroTitle,
          description: proHeroDescription,
          primaryCta:
            homePayload?.hero?.primaryCta || data.hero.primaryCta || existing.hero.primaryCta,
          secondaryCta:
            homePayload?.hero?.secondaryCta ||
            data.hero.secondaryCta ||
            existing.hero.secondaryCta,
        },
        heroShowcase: homePayload?.heroShowcase ?? existing.heroShowcase,
        categoriesSection: homePayload?.categoriesSection ?? existing.categoriesSection,
        whyChooseUsSection: homePayload?.whyChooseUsSection ?? existing.whyChooseUsSection,
        features:
          homePayload?.features && homePayload.features.length > 0
            ? homePayload.features
            : data.boxes && data.boxes.length > 0
              ? data.boxes.map((b) => ({
                  id: b.id,
                  title: b.title,
                  description: b.description,
                  icon: b.icon,
                }))
              : existing.features,
        featuredProsSection: homePayload?.featuredProsSection ?? existing.featuredProsSection,
        ctaDualBanner: homePayload?.ctaDualBanner ?? existing.ctaDualBanner,
      },
      {
        updatedBy: adminUserId ?? null,
        metaTitle: data.seo?.metaTitle,
        metaDescription: data.seo?.metaDescription,
        keywords: data.seo?.keywords,
        pageTextsSnapshot: data.pageTexts,
      },
    );
    return true;
  }

  // 1C. PRE-LOGIN HOME PAGE
  if (slug === "guest-home") {
    const mergedTexts: Record<string, string> = {
      ...(data.pageTexts && typeof data.pageTexts === "object" ? data.pageTexts : {}),
    };
    if (data.hero?.eyebrow) mergedTexts["hero.label"] = data.hero.eyebrow;
    if (data.hero?.title) mergedTexts["hero.title"] = data.hero.title;
    if (data.hero?.description) mergedTexts["hero.description"] = data.hero.description;
    if (data.seo?.metaTitle) mergedTexts["__seo.metaTitle"] = data.seo.metaTitle;
    if (data.seo?.metaDescription) mergedTexts["__seo.metaDescription"] = data.seo.metaDescription;
    if (data.seo?.keywords) mergedTexts["__seo.keywords"] = data.seo.keywords;
    await writePageTexts("guest-home", mergedTexts);
    await saveCmsPageRecord({
      slug: "guest-home",
      title: "Pre-Login Home",
      content: mergedTexts["hero.description"] || data.hero.description || "",
      metaTitle:
        data.seo?.metaTitle || "Klick-Pro — Trusted Marketplace for Clients & Professionals",
      metaDescription: data.seo?.metaDescription || data.hero.description || "",
      keywords:
        data.seo?.keywords ||
        "klick-pro, hire professionals, offer services, milestone escrow, zero commission",
      pageKey: "guest-home",
      isCustom: false,
      payload: { hero: data.hero, pageTexts: mergedTexts },
      pageTextsSnapshot: mergedTexts,
      updatedBy: adminUserId ?? null,
    });
    return true;
  }

  // 2. ABOUT US PAGE
  if (slug === "about") {
    if (data.pageTexts && typeof data.pageTexts === "object") {
      const syncedAboutTexts: Record<string, string> = { ...data.pageTexts };
      if (data.hero?.eyebrow) syncedAboutTexts["hero.label"] = data.hero.eyebrow;
      await writePageTexts("about", syncedAboutTexts);
    }
    await writeCmsContent(
      {
        hero: {
          label: data.hero.eyebrow,
          title: data.hero.title,
          description: data.hero.description,
        },
        cards: data.boxes.map((b) => ({
          id: b.id,
          title: b.title,
          description: b.description,
          icon: (b.icon as "shield" | "handshake" | "award" | "briefcase" | "users") || "shield",
        })),
        sectionOrder: ["hero", "features"],
      },
      {
        updatedBy: adminUserId ?? null,
        metaTitle: data.seo?.metaTitle,
        metaDescription: data.seo?.metaDescription,
        keywords: data.seo?.keywords,
        pageTextsSnapshot: data.pageTexts,
      },
    );
    return true;
  }

  // 3. MARKETING PAGES
  if (marketingPageIds.includes(slug as MarketingPageId)) {
    const pageId = slug as MarketingPageId;
    const def = STANDARD_CMS_PAGES.find((p) => p.slug === slug);
    if (data.pageTexts && typeof data.pageTexts === "object") {
      const syncedMarketingTexts: Record<string, string> = { ...data.pageTexts };
      if (data.hero?.eyebrow) syncedMarketingTexts["hero.label"] = data.hero.eyebrow;
      if (data.hero?.title) syncedMarketingTexts["hero.title"] = data.hero.title;
      if (data.hero?.description) syncedMarketingTexts["hero.description"] = data.hero.description;
      await writePageTexts(slug, syncedMarketingTexts);
    }
    await writeMarketingContent(
      pageId,
      {
        hero: {
          label: data.hero.eyebrow,
          title: data.hero.title,
          description: data.hero.description,
        },
        features: data.boxesSection
          ? {
              label: "Features",
              title: data.boxesSection.title || "",
              description: data.boxesSection.subtitle || "",
            }
          : undefined,
        items: data.boxes.map((b) => ({
          id: b.id,
          title: b.title,
          description: b.description,
          icon: b.icon,
          buttonText: b.buttonText,
          buttonLink: b.buttonLink,
        })),
        cta: data.cta,
      },
      {
        title: def?.title || data.title,
        updatedBy: adminUserId ?? null,
        metaTitle: data.seo?.metaTitle,
        metaDescription: data.seo?.metaDescription,
        keywords: data.seo?.keywords,
        pageTextsSnapshot: data.pageTexts,
      },
    );
    return true;
  }

  // 4. CUSTOM PAGES - Persist to PostgreSQL
  const sectionsPayload = {
    hero: data.hero,
    boxesSection: data.boxesSection,
    boxes: data.boxes,
    sections: data.sections || [],
  };

  await saveCmsPageRecord({
    slug,
    title: data.title,
    content: data.hero.description,
    metaTitle: data.seo?.metaTitle || `${data.title} | Klick-Pro`,
    metaDescription: data.seo?.metaDescription || data.hero.description,
    keywords: data.seo?.keywords || "",
    pageKey: slug,
    isCustom: true,
    payload: sectionsPayload,
    updatedBy: adminUserId ?? null,
  });

  return true;
}

export async function createCustomCmsPage(
  title: string,
  rawSlug: string,
  adminUserId?: number | null,
): Promise<CmsPageData> {
  const cleanSlug = rawSlug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!cleanSlug) throw new Error("Invalid page slug");
  if (STANDARD_CMS_PAGES.some((p) => p.slug === cleanSlug)) {
    throw new Error("That slug is reserved by a built-in page.");
  }

  const newPage: CmsPageData = {
    slug: cleanSlug,
    title,
    isCustom: true,
    hero: {
      eyebrow: "NEW PAGE",
      title,
      description: "Manage this page content directly in the CMS visual editor.",
      primaryCta: "Contact Us",
      primaryCtaLink: "/contact",
      secondaryCta: "Browse Services",
      secondaryCtaLink: "/services",
    },
    boxesSection: {
      title: "Page Highlights",
      subtitle: "Click on any text or box to customize.",
    },
    boxes: [
      {
        id: `box-${Date.now()}-1`,
        title: "Quality Deliverables",
        description: "Verified professionals vetted for track record and reliability.",
        icon: "shield",
      },
      {
        id: `box-${Date.now()}-2`,
        title: "Milestone Security",
        description: "Funds are protected in escrow until you approve the work.",
        icon: "briefcase",
      },
      {
        id: `box-${Date.now()}-3`,
        title: "Fast Collaboration",
        description: "Real-time communication, updates, and clear timelines.",
        icon: "users",
      },
    ],
    seo: {
      metaTitle: `${title} | Klick-Pro`,
      metaDescription: `Explore ${title} on Klick-Pro verified marketplace.`,
      keywords: `klick-pro, ${cleanSlug}`,
    },
    updatedAt: new Date().toISOString(),
  };

  await saveCmsPage(newPage, adminUserId);
  return newPage;
}

export async function deleteCustomCmsPage(
  slugInput: string,
  adminUserId?: number | null,
): Promise<boolean> {
  const slug = normalizeSlug(slugInput);
  if (STANDARD_CMS_PAGES.some((p) => p.slug === slug)) {
    throw new Error("Cannot delete built-in marketplace page.");
  }

  await deleteCustomCmsPageRecord(slug, adminUserId);
  return true;
}
