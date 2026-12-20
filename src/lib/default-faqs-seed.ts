import "server-only";
import { db } from "@/lib/db";
import { DEFAULT_FAQ_ITEMS } from "@/lib/default-faqs";

const SEED_FLAG_KEY = "default_faqs_seeded";

/**
 * Seeds the built-in default FAQs into the database once so admins can view,
 * reorder, edit, or delete them alongside any newly created FAQs.
 */
export async function ensureDefaultFaqsSeededIfEmpty(options?: {
  forceWhenEmpty?: boolean;
}): Promise<number> {
  const existingCount = await db.faq.count();
  if (existingCount > 0) {
    return 0;
  }

  if (!options?.forceWhenEmpty) {
    const flag = await db.platformSetting.findUnique({ where: { key: SEED_FLAG_KEY } });
    if (flag?.value === "true") {
      return 0;
    }
  }

  await db.$transaction(async (tx) => {
    const countInsideTx = await tx.faq.count();
    if (countInsideTx === 0) {
      await tx.faq.createMany({
        data: DEFAULT_FAQ_ITEMS.map((item) => ({
          category: item.category,
          question: item.question,
          answer: item.answer,
          displayOrder: item.displayOrder,
          status: "PUBLISHED",
        })),
      });
    }
    await tx.platformSetting.upsert({
      where: { key: SEED_FLAG_KEY },
      create: {
        key: SEED_FLAG_KEY,
        value: "true",
        description: "Tracks whether built-in default FAQs have been seeded into the FAQ table.",
        category: "GENERAL",
      },
      update: { value: "true" },
    });
  });

  return DEFAULT_FAQ_ITEMS.length;
}
