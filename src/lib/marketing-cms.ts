import "server-only";

import { getCmsPageRecord, saveCmsPageRecord } from "@/lib/cms-db";
import {
  marketingDefaults,
  marketingPageIds,
  type MarketingPageContent,
  type MarketingPageId,
  type MarketingItem,
} from "@/lib/marketing-cms-shared";

export { marketingDefaults, marketingPageIds } from "@/lib/marketing-cms-shared";
export type {
  MarketingPageContent,
  MarketingPageId,
  MarketingItem,
} from "@/lib/marketing-cms-shared";

export async function readMarketingContent(page: MarketingPageId): Promise<MarketingPageContent> {
  const defaults = marketingDefaults[page];
  const record = await getCmsPageRecord(page);
  if (!record?.payload) return defaults;

  const data = record.payload as Partial<MarketingPageContent>;
  if (!data.hero || !Array.isArray(data.items)) {
    return defaults;
  }

  return {
    hero: {
      label: typeof data.hero.label === "string" ? data.hero.label : defaults.hero.label,
      title: typeof data.hero.title === "string" ? data.hero.title : defaults.hero.title,
      description:
        typeof data.hero.description === "string"
          ? data.hero.description
          : defaults.hero.description,
      primaryCta: data.hero.primaryCta ?? defaults.hero.primaryCta,
      primaryCtaLink: data.hero.primaryCtaLink ?? defaults.hero.primaryCtaLink,
      secondaryCta: data.hero.secondaryCta ?? defaults.hero.secondaryCta,
      secondaryCtaLink: data.hero.secondaryCtaLink ?? defaults.hero.secondaryCtaLink,
    },
    features: data.features ?? defaults.features,
    items: data.items.length > 0 ? data.items : defaults.items,
    cta: data.cta ?? defaults.cta,
  };
}

export async function writeMarketingContent(
  page: MarketingPageId,
  content: MarketingPageContent,
  options?: {
    title?: string;
    updatedBy?: number | null;
    metaTitle?: string;
    metaDescription?: string;
    keywords?: string;
    pageTextsSnapshot?: Record<string, string>;
  },
): Promise<MarketingPageContent> {
  const title =
    options?.title ||
    page
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");

  await saveCmsPageRecord({
    slug: page,
    title,
    content: content.hero.description,
    metaTitle: options?.metaTitle || `${title} | Klick-Pro Verified Marketplace`,
    metaDescription: options?.metaDescription || content.hero.description,
    keywords: options?.keywords || `klick-pro, ${page}, verified professionals, escrow`,
    pageKey: page,
    isCustom: false,
    payload: content as unknown as Record<string, unknown>,
    pageTextsSnapshot: options?.pageTextsSnapshot,
    updatedBy: options?.updatedBy ?? null,
  });

  return content;
}
