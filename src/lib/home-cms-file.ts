import "server-only";

import { getCmsPageRecord, saveCmsPageRecord } from "@/lib/cms-db";
import {
  defaultHomeContent,
  defaultProfessionalHomeContent,
  type HomeContent,
  type HomeFeature,
  type HomeConfidenceMetric,
  type HomeCategoryItem,
} from "@/lib/home-cms-shared";

export { defaultHomeContent, defaultProfessionalHomeContent };
export type {
  HomeContent,
  HomeFeature,
  HomeConfidenceMetric,
  HomeCategoryItem,
};

function mergeHomeContent(parsed: Partial<HomeContent>, defaults: HomeContent): HomeContent {
  return {
    hero: {
      eyebrow: parsed.hero?.eyebrow ?? defaults.hero.eyebrow,
      title: parsed.hero?.title ?? defaults.hero.title,
      description: parsed.hero?.description ?? defaults.hero.description,
      primaryCta: parsed.hero?.primaryCta ?? defaults.hero.primaryCta,
      secondaryCta: parsed.hero?.secondaryCta ?? defaults.hero.secondaryCta,
      trustItems:
        Array.isArray(parsed.hero?.trustItems) && parsed.hero.trustItems.length === 3
          ? parsed.hero.trustItems
          : defaults.hero.trustItems,
    },
    heroShowcase: parsed.heroShowcase ?? defaults.heroShowcase,
    categoriesSection: parsed.categoriesSection ?? defaults.categoriesSection,
    whyChooseUsSection: parsed.whyChooseUsSection ?? defaults.whyChooseUsSection,
    features:
      Array.isArray(parsed.features) && parsed.features.length > 0
        ? parsed.features
        : defaults.features,
    featuredProsSection: parsed.featuredProsSection ?? defaults.featuredProsSection,
    ctaDualBanner: parsed.ctaDualBanner ?? defaults.ctaDualBanner,
  };
}

export async function readHomeContent(): Promise<HomeContent> {
  const record = await getCmsPageRecord("home");
  if (!record?.payload) return defaultHomeContent;
  return mergeHomeContent(record.payload as Partial<HomeContent>, defaultHomeContent);
}

export async function writeHomeContent(
  value: HomeContent,
  options?: { updatedBy?: number | null; metaTitle?: string; metaDescription?: string; keywords?: string },
): Promise<HomeContent> {
  await saveCmsPageRecord({
    slug: "home",
    title: "Home",
    content: value.hero.description,
    metaTitle: options?.metaTitle || "Klick-Pro | Verified Professional Marketplace & Milestone Escrow",
    metaDescription:
      options?.metaDescription ||
      "Connect with verified service professionals for residential, commercial, and industrial projects with milestone escrow protection.",
    keywords:
      options?.keywords ||
      "local services, verified professionals, escrow, home repair, commercial contractors",
    pageKey: "home",
    isCustom: false,
    payload: value as unknown as Record<string, unknown>,
    updatedBy: options?.updatedBy ?? null,
  });
  return value;
}

export async function readProfessionalHomeContent(): Promise<HomeContent> {
  const record = await getCmsPageRecord("professional-home");
  if (!record?.payload) return defaultProfessionalHomeContent;
  return mergeHomeContent(record.payload as Partial<HomeContent>, defaultProfessionalHomeContent);
}

export async function writeProfessionalHomeContent(
  value: HomeContent,
  options?: {
    updatedBy?: number | null;
    metaTitle?: string;
    metaDescription?: string;
    keywords?: string;
    pageTextsSnapshot?: Record<string, string>;
  },
): Promise<HomeContent> {
  await saveCmsPageRecord({
    slug: "professional-home",
    title: "Professional Home",
    content: value.hero.description,
    metaTitle: options?.metaTitle || "Professional Workspace Home | Klick-Pro",
    metaDescription:
      options?.metaDescription ||
      "Discover open client requirements, submit quotes, track ongoing projects, and manage your earnings with 100% milestone payouts.",
    keywords: options?.keywords || "klick-pro, professional home, find jobs, milestone escrow",
    pageKey: "professional-home",
    isCustom: false,
    payload: value as unknown as Record<string, unknown>,
    pageTextsSnapshot: options?.pageTextsSnapshot,
    updatedBy: options?.updatedBy ?? null,
  });
  return value;
}
