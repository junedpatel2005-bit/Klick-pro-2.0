import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sessionCookie, verifySession } from "@/lib/auth";
import { sendCustomEmail, isEmailConfigured, type EmailAttachment } from "@/lib/email";
import { interpolateVariables, renderEmailHtml } from "@/lib/email-templates/render";
import { EMAIL_TEMPLATE_REGISTRY } from "@/lib/email-templates/registry";
import { extractTemplatePlaceholders, isSafeEmailActionUrl } from "@/lib/validation-utils";
import {
  buildWalletTopupReceiptPdf,
  buildWithdrawalReceiptPdf,
} from "@/lib/reports/pdf/wallet-receipt-pdf";

async function getAdminSession(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return null;
  try {
    const session = await verifySession(token);
    return session.role === "ADMIN" ? session : null;
  } catch {
    return null;
  }
}

const testSendSchema = z.object({
  recipientEmail: z.string().email("Valid email address is required"),
  subject: z.string().min(1),
  heading: z.string().min(1),
  bodyText: z.string().min(1),
  actionText: z.string().nullable().optional(),
  actionUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (value) => isSafeEmailActionUrl(value),
      "Button link must be an http/https URL, a site-relative path starting with /, or a valid placeholder.",
    )
    .nullable()
    .optional(),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const admin = await getAdminSession(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }

  const { key } = await params;
  const def = EMAIL_TEMPLATE_REGISTRY[key];
  if (!def) {
    return NextResponse.json({ error: "Invalid template key." }, { status: 404 });
  }

  if (!isEmailConfigured()) {
    return NextResponse.json(
      {
        error:
          "SMTP is not configured on this server. Please set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS in .env.",
      },
      { status: 503 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = testSendSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      { error: firstIssue?.message || "Please check the test email fields." },
      { status: 400 },
    );
  }

  const { recipientEmail, subject, heading, bodyText, actionText, actionUrl } = parsed.data;
  const allowedPlaceholders = new Set([
    ...def.variables.map((v) => v.key),
    "action_url",
    "website_url",
    "support_email",
    "user_name",
    "year",
  ]);
  const unknownPlaceholders = extractTemplatePlaceholders(
    [subject, heading, bodyText, actionText ?? "", actionUrl ?? ""].join("\n"),
  ).filter((name) => !allowedPlaceholders.has(name));
  if (unknownPlaceholders.length > 0) {
    return NextResponse.json(
      {
        error: `Unknown template placeholder(s): ${unknownPlaceholders.map((p) => `{{${p}}}`).join(", ")}.`,
      },
      { status: 400 },
    );
  }

  // Hydrate with sample data
  const renderedSubject = `[TEST PREVIEW] ${interpolateVariables(subject, def.sampleData)}`;
  const renderedHeading = interpolateVariables(heading, def.sampleData);
  const renderedBody = interpolateVariables(bodyText, def.sampleData);
  const renderedActionUrl = actionUrl ? interpolateVariables(actionUrl, def.sampleData) : null;

  const appOrigin = process.env.APP_URL?.trim() || "https://klick-pro.com";

  // Build sample info box from template variables
  const sampleDetails = def.variables
    .filter((v) => !["client_name", "user_name", "support_email"].includes(v.key))
    .map((v) => ({
      label: v.label,
      value: String(def.sampleData[v.key] || v.sample),
    }))
    .filter((d) => d.value.trim());

  const html = renderEmailHtml({
    subject: renderedSubject,
    heading: renderedHeading,
    bodyText: renderedBody,
    actionText: actionText || null,
    actionUrl: renderedActionUrl,
    websiteUrl: appOrigin,
    details: sampleDetails,
  });

  try {
    let attachments: EmailAttachment[] | undefined;
    if (key === "wallet_topup_receipt") {
      const receiptNo = def.sampleData.receipt_no || "RCP-WT-1042";
      const pdf = await buildWalletTopupReceiptPdf({
        receiptNo,
        amount: 5000,
        updatedBalanceLabel: def.sampleData.updated_balance || "INR 12,500",
        transactionRef: def.sampleData.transaction_ref || "pay_Rzp901238",
        paymentMethod: def.sampleData.payment_method || "Razorpay Checkout",
        user: {
          name: def.sampleData.user_name || "Sample User",
          email: recipientEmail,
        },
      });
      attachments = [{ filename: `${receiptNo}.pdf`, content: pdf, contentType: "application/pdf" }];
    } else if (
      key === "withdrawal_requested_receipt" ||
      key === "withdrawal_completed_receipt" ||
      key === "withdrawal_failed_notice"
    ) {
      const receiptNo = def.sampleData.receipt_no || "WD-204";
      const status =
        key === "withdrawal_completed_receipt"
          ? "COMPLETED"
          : key === "withdrawal_failed_notice"
            ? "FAILED"
            : "REQUESTED";
      const pdf = await buildWithdrawalReceiptPdf({
        receiptNo,
        status,
        amount: 8500,
        destination: def.sampleData.destination || "HDFC Bank ****4821",
        updatedBalanceLabel: def.sampleData.updated_balance || "INR 4,000",
        utr: def.sampleData.utr,
        failureReason: def.sampleData.failure_reason,
        user: {
          name: def.sampleData.user_name || "Sample User",
          email: recipientEmail,
        },
      });
      attachments = [{ filename: `${receiptNo}.pdf`, content: pdf, contentType: "application/pdf" }];
    }

    const result = await sendCustomEmail({
      to: recipientEmail,
      subject: renderedSubject,
      html,
      text: renderedBody,
      attachments,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.reason || "Failed to dispatch test email." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      message: `Test email sent successfully to ${recipientEmail}`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed sending test email", details: String(err) },
      { status: 500 },
    );
  }
}
