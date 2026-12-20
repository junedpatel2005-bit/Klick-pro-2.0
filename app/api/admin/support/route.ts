import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/admin-auth";
import { DEFAULT_FAQ_ITEMS } from "@/lib/default-faqs";
import { ensureDefaultFaqsSeededIfEmpty } from "@/lib/default-faqs-seed";
import { capitalizeFirst, capitalizeWords } from "@/lib/utils";

const input = z.object({
  question: z.string().trim().min(2).max(300),
  answer: z.string().trim().min(2).max(4000),
  displayOrder: z.coerce.number().int().min(0).default(0),
  category: z.string().trim().max(80).nullish(),
  status: z.enum(["PUBLISHED", "DRAFT"]).default("PUBLISHED"),
});

const contactStatusInput = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]),
});

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return auth.response;

  const url = request.nextUrl;
  const action = url.searchParams.get("action");

  // Re-seed default FAQs if requested
  if (action === "seed") {
    const existingCount = await db.faq.count();
    if (existingCount > 0) {
      return NextResponse.json(
        { message: "FAQs already present in database.", count: existingCount },
        { status: 200 },
      );
    }

    await db.faq.createMany({
      data: DEFAULT_FAQ_ITEMS.map((item) => ({
        category: item.category,
        question: item.question,
        answer: item.answer,
        displayOrder: item.displayOrder,
        status: "PUBLISHED",
      })),
    });

    const faqs = await db.faq.findMany({ orderBy: [{ displayOrder: "asc" }, { id: "asc" }] });
    revalidatePath("/faq");
    return NextResponse.json({ ok: true, count: faqs.length, faqs }, { status: 201 });
  }

  // Ensure built-in FAQs are preserved in the DB before adding the first custom FAQ
  try {
    await ensureDefaultFaqsSeededIfEmpty({ forceWhenEmpty: true });
  } catch (err) {
    console.error("[Admin Support API] Failed to seed default FAQs:", err);
  }

  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Add both a question and an answer." }, { status: 400 });

  const data = parsed.data;
  const formattedCategory = data.category ? capitalizeWords(data.category) : "General";
  const formattedQuestion = capitalizeFirst(data.question);
  const formattedAnswer = capitalizeFirst(data.answer);

  const faq = await db.faq.create({
    data: {
      question: formattedQuestion,
      answer: formattedAnswer,
      category: formattedCategory,
      displayOrder: data.displayOrder,
      status: data.status,
    },
  });
  revalidatePath("/faq");
  return NextResponse.json({ faq }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return auth.response;
  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id))
    return NextResponse.json({ error: "Invalid FAQ item." }, { status: 400 });
  const parsed = input.partial().safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid FAQ update." }, { status: 400 });

  const updateData: {
    question?: string;
    answer?: string;
    category?: string | null;
    displayOrder?: number;
    status?: string;
  } = {};

  if (parsed.data.question !== undefined) updateData.question = capitalizeFirst(parsed.data.question);
  if (parsed.data.answer !== undefined) updateData.answer = capitalizeFirst(parsed.data.answer);
  if (parsed.data.category !== undefined) {
    updateData.category = parsed.data.category ? capitalizeWords(parsed.data.category) : "General";
  }
  if (parsed.data.displayOrder !== undefined) updateData.displayOrder = parsed.data.displayOrder;
  if (parsed.data.status !== undefined) updateData.status = parsed.data.status;

  try {
    const faq = await db.faq.update({ where: { id }, data: updateData });
    revalidatePath("/faq");
    return NextResponse.json({ faq });
  } catch {
    return NextResponse.json({ error: "Unable to update FAQ item." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return auth.response;

  const contactId = Number(request.nextUrl.searchParams.get("contactId"));
  if (!Number.isInteger(contactId)) {
    return NextResponse.json({ error: "Invalid contact request ID." }, { status: 400 });
  }

  const parsed = contactStatusInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid status value." }, { status: 400 });
  }

  try {
    const updated = await db.contactRequest.update({
      where: { id: contactId },
      data: { status: parsed.data.status },
    });
    return NextResponse.json({ ok: true, contactRequest: updated });
  } catch {
    return NextResponse.json({ error: "Unable to update contact request status." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return auth.response;

  const url = request.nextUrl;
  const rawId = url.searchParams.get("id")?.trim();
  const rawContactId = url.searchParams.get("contactId")?.trim();

  if (rawContactId) {
    const contactId = Number(rawContactId);
    if (!Number.isInteger(contactId) || contactId < 1) {
      return NextResponse.json({ error: "Invalid contact request ID." }, { status: 400 });
    }
    const deleted = await db.contactRequest
      .deleteMany({ where: { id: contactId } });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Contact request not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, deletedContactId: contactId });
  }

  if (!rawId) {
    return NextResponse.json({ error: "FAQ item ID is required." }, { status: 400 });
  }
  const id = Number(rawId);
  if (!Number.isInteger(id) || id < 1) {
    return NextResponse.json({ error: "Invalid item ID." }, { status: 400 });
  }

  const deleted = await db.faq.deleteMany({ where: { id } });
  if (deleted.count === 0) {
    return NextResponse.json({ error: "FAQ item not found." }, { status: 404 });
  }
  revalidatePath("/faq");
  return NextResponse.json({ ok: true, deletedFaqId: id });
}
