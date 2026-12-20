import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { sendContactInquiryNotification } from "@/lib/email";
import { capitalizeFirst, capitalizeWords } from "@/lib/utils";

const schema = z.object({
  name: z
    .string({ error: "Please enter your name." })
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(120, "Name cannot exceed 120 characters."),
  email: z
    .string({ error: "Please enter your email address." })
    .trim()
    .email("Please enter a valid email address.")
    .max(250, "Email address is too long."),
  subject: z
    .string({ error: "Please enter a subject." })
    .trim()
    .min(2, "Subject must be at least 2 characters.")
    .max(180, "Subject cannot exceed 180 characters."),
  message: z
    .string({ error: "Please enter a message." })
    .trim()
    .min(5, "Message must be at least 5 characters.")
    .max(4000, "Message cannot exceed 4,000 characters."),
  phone: z.string().trim().max(50, "Phone number is too long.").optional(),
  role: z.string().trim().max(100).optional(),
  topic: z.string().trim().max(100).optional(),
});

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!rateLimit(`contact:${ip}`, 5, 60_000)) {
    return NextResponse.json(
      { error: "Too many messages sent. Please wait a moment before trying again." },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const fields = Object.fromEntries(
      parsed.error.issues.map((issue) => [String(issue.path[0] ?? "form"), issue.message]),
    );
    const firstMessage = parsed.error.issues[0]?.message || "Please check your contact details.";
    return NextResponse.json({ error: firstMessage, fields }, { status: 400 });
  }

  const { name, email, subject, message, phone, role, topic } = parsed.data;

  // Extract phone, role, topic from message if embedded
  let userPhone = phone?.trim() || "";
  let userRole = role?.trim() || "";
  let userTopic = topic?.trim() || "";
  const rawMessage = message.trim();

  if (!userPhone) {
    const phoneMatch = rawMessage.match(/Phone:\s*([^\n]+)/i);
    if (phoneMatch && phoneMatch[1] && phoneMatch[1].trim() !== "Not provided") {
      userPhone = phoneMatch[1].trim();
    }
  }
  if (!userRole) {
    const roleMatch = rawMessage.match(/Role:\s*([^\n]+)/i);
    if (roleMatch && roleMatch[1]) {
      userRole = roleMatch[1].trim();
    }
  }
  if (!userTopic) {
    const topicMatch = subject.match(/^\[(.*?)\]/);
    if (topicMatch && topicMatch[1]) {
      userTopic = topicMatch[1].trim();
    }
  }

  // Clean actual user message without metadata prefixes
  const cleanMessage =
    rawMessage
      .replace(/^Role:[^\n]*\n?/im, "")
      .replace(/^Phone:[^\n]*\n?/im, "")
      .replace(/^Topic:[^\n]*\n?/im, "")
      .replace(/^Message:\s*/im, "")
      .trim() || rawMessage;

  // Rule 5: Format user-entered details with first-letter capitalization
  const formattedName = capitalizeWords(name);
  const formattedSubject = capitalizeFirst(subject.replace(/^\[.*?\]\s*/, "") || subject);
  const formattedMessage = capitalizeFirst(cleanMessage);

  const contactRecord = await db.contactRequest.create({
    data: {
      name: formattedName,
      email: email.toLowerCase().trim(),
      subject: formattedSubject,
      message: `Role: ${userRole || "Client looking to hire"}\nPhone: ${userPhone || "Not provided"}\nTopic: ${userTopic || "General Question"}\n\nMessage:\n${formattedMessage}`,
    },
  });

  // Send rich HTML notification email to admin (junedpatel2005@gmail.com)
  try {
    await sendContactInquiryNotification({
      contactId: contactRecord.id,
      name: formattedName,
      email: email.trim(),
      subject: formattedSubject,
      message: formattedMessage,
      phone: userPhone,
      role: userRole,
      topic: userTopic,
    });
  } catch (err) {
    console.error("[Contact] Failed to send contact notification email:", err);
  }

  return NextResponse.json({ ok: true, id: contactRecord.id });
}

export async function GET() {
  return NextResponse.json({ ok: true });
}
