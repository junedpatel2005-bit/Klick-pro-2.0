import "server-only";

import { getCmsPageRecord, saveCmsPageRecord } from "@/lib/cms-db";
import { sanitizeCmsHtml } from "@/lib/sanitizeCmsHtml";
import {
  defaultContent,
  isCmsIcon,
  type CmsCard,
  type CmsContent,
  type CmsIcon,
} from "@/lib/cms-content-shared";

export { defaultContent, type CmsCard, type CmsContent, type CmsIcon };

export async function readCmsContent(): Promise<CmsContent> {
  const record = await getCmsPageRecord("about");
  if (!record?.payload) return defaultContent;

  const data = record.payload;
  const hero = data.hero as Record<string, unknown> | undefined;
  const cards = Array.isArray(data.cards) ? data.cards : [];
  if (!hero || !cards.length) return defaultContent;

  return {
    hero: {
      label: typeof hero.label === "string" ? hero.label : defaultContent.hero.label,
      title: typeof hero.title === "string" ? hero.title : defaultContent.hero.title,
      description:
        typeof hero.description === "string"
          ? sanitizeCmsHtml(hero.description)
          : defaultContent.hero.description,
    },
    cards: cards
      .filter((card): card is Record<string, unknown> => Boolean(card && typeof card === "object"))
      .map((card, index) => ({
        id: typeof card.id === "string" && card.id ? card.id : `card-${index + 1}`,
        title: typeof card.title === "string" ? card.title : "New card",
        description: typeof card.description === "string" ? card.description : "",
        icon: isCmsIcon(card.icon) ? card.icon : "shield",
      })),
    sectionOrder:
      Array.isArray(data.sectionOrder) &&
      data.sectionOrder.length === 2 &&
      data.sectionOrder.includes("hero") &&
      data.sectionOrder.includes("features")
        ? (data.sectionOrder as Array<"hero" | "features">)
        : defaultContent.sectionOrder,
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function writeCmsContent(
  content: Omit<CmsContent, "updatedAt">,
  options?: {
    updatedBy?: number | null;
    metaTitle?: string;
    metaDescription?: string;
    keywords?: string;
    pageTextsSnapshot?: Record<string, string>;
  },
): Promise<CmsContent> {
  const nowIso = new Date().toISOString();
  const next: CmsContent = {
    hero: {
      label: content.hero.label.trim(),
      title: content.hero.title.trim(),
      description: sanitizeCmsHtml(content.hero.description),
    },
    cards: content.cards.map((card) => ({
      id: card.id,
      title: card.title.trim(),
      description: card.description.trim(),
      icon: card.icon,
    })),
    sectionOrder: content.sectionOrder,
    updatedAt: nowIso,
  };

  await saveCmsPageRecord({
    slug: "about",
    title: "About Us",
    content: next.hero.description,
    metaTitle: options?.metaTitle || "About Klick-Pro | Mission, Values & Platform Verification",
    metaDescription:
      options?.metaDescription ||
      "Learn how Klick-Pro protects clients and professionals with verified identities and escrow safeguards.",
    keywords:
      options?.keywords || "about klick-pro, trust, escrow, service guarantee, verified contractors",
    pageKey: "about",
    isCustom: false,
    payload: next as unknown as Record<string, unknown>,
    pageTextsSnapshot: options?.pageTextsSnapshot,
    updatedBy: options?.updatedBy ?? null,
  });

  return next;
}
