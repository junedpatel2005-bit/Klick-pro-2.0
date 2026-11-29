import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { emitRealtimeNotification, emitAdminOverviewUpdate } from "@/lib/realtime";
import {
  formatWithdrawalDestinationLabel,
  notifyWithdrawalReceipt,
} from "@/lib/marketplace-notifications";

async function isAdmin(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return false;
  try {
    return (await verifySession(token)).role === "ADMIN";
  } catch {
    return false;
  }
}

const bodySchema = z.object({
  status: z.enum(["PROCESSING", "COMPLETED", "FAILED"]),
  failureReason: z.string().trim().max(300).optional(),
  utr: z.string().trim().max(100).optional(),
});

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin(request)))
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0)
    return NextResponse.json({ error: "Invalid withdrawal id." }, { status: 400 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "A valid status is required." }, { status: 400 });
  const withdrawal = await db.projectWithdrawal.findUnique({ where: { id } });
  if (!withdrawal || (withdrawal.status !== "PENDING" && withdrawal.status !== "PROCESSING"))
    return NextResponse.json(
      { error: "Only pending or processing withdrawal requests can be updated." },
      { status: 409 },
    );
  try {
    const updated = await db.$transaction(async (tx) => {
      const current = await tx.projectWithdrawal.findUnique({ where: { id } });
      if (!current || (current.status !== "PENDING" && current.status !== "PROCESSING")) {
        throw new Error("Professional wallet reservation is no longer available.");
      }

      let notificationToEmit: {
        userId: number;
        type: string;
        title: string;
        description: string;
        href: string;
        id?: number;
      } | null = null;

      const wallet = await tx.wallet.findUnique({ where: { userId: current.professionalId } });
      if (!wallet) throw new Error("Professional wallet not found.");

      const earningsHref = "/earnings";

      const routedExternally = Boolean(current.paymentId || current.providerTransferId);
      const suppliedUtr = parsed.data.utr?.trim() ?? "";
      const verifiedUtr = suppliedUtr || (routedExternally ? current.utr?.trim() ?? "" : "");

      if (parsed.data.status === "COMPLETED") {
        if (!verifiedUtr || verifiedUtr.length < 4 || /^KP\d{13,}$/.test(verifiedUtr)) {
          throw new Error("VERIFIED_UTR_REQUIRED");
        }
      }

      const claimed = await tx.projectWithdrawal.updateMany({
        where: { id, status: { in: ["PENDING", "PROCESSING"] } },
        data: {
          status: parsed.data.status,
          processedAt: new Date(),
          failureReason:
            parsed.data.status === "FAILED"
              ? (parsed.data.failureReason ?? "Rejected by admin.")
              : null,
          utr: parsed.data.status === "COMPLETED" ? verifiedUtr : (parsed.data.utr?.trim() || undefined),
        },
      });
      if (claimed.count !== 1) {
        throw new Error("Professional wallet reservation is no longer available.");
      }

      if (parsed.data.status === "COMPLETED") {
        if (!(current.status === "PROCESSING" && routedExternally)) {
          const settled = await tx.wallet.updateMany({
            where: {
              id: wallet.id,
              balance: { gte: current.amount },
              pendingBalance: { gte: current.amount },
            },
            data: {
              balance: { decrement: current.amount },
              pendingBalance: { decrement: current.amount },
            },
          });
          if (settled.count !== 1)
            throw new Error("Professional wallet reservation is no longer available.");
        }

        // Record transaction ledger row (idempotent)
        await tx.walletTransaction.upsert({
          where: { idempotencyKey: `payout-${current.id}` },
          create: {
            walletId: wallet.id,
            amount: -current.amount,
            type: "WITHDRAWAL",
            status: "COMPLETED",
            description: `Withdrawal of ₹${current.amount.toLocaleString(
              "en-IN",
            )} approved & paid by Admin (${current.destinationType || "BANK"})`,
            idempotencyKey: `payout-${current.id}`,
            metadataJson: JSON.stringify({
              withdrawalId: current.id,
              destinationType: current.destinationType,
              destinationLabel: current.destinationLabel,
              utr: verifiedUtr,
            }),
          },
          update: { status: "COMPLETED" },
        });
      } else if (parsed.data.status === "PROCESSING") {
        // Payout approved and dispatched to bank
        const notif = await tx.userNotification.create({
          data: {
            userId: current.professionalId,
            type: "PAYOUT_PROCESSING",
            title: "Withdrawal Approved by Admin",
            description: `Your withdrawal request of ₹${current.amount.toLocaleString(
              "en-IN",
            )} was approved by Admin. Payout transfer is in progress — please wait for money in your account.`,
            href: earningsHref,
          },
        });

        notificationToEmit = {
          userId: current.professionalId,
          type: notif.type,
          title: notif.title,
          description: notif.description ?? "",
          href: earningsHref,
          id: notif.id,
        };
      } else {
        // FAILED: restore balance if already deducted via payouts route, else unreserve pendingBalance
        if (current.status === "PROCESSING" && routedExternally) {
          await tx.wallet.update({
            where: { id: wallet.id },
            data: { balance: { increment: current.amount } },
          });
        } else {
          await tx.wallet.updateMany({
            where: { id: wallet.id, pendingBalance: { gte: current.amount } },
            data: { pendingBalance: { decrement: current.amount } },
          });
        }
      }

      const updatedWithdrawal = await tx.projectWithdrawal.findUniqueOrThrow({ where: { id } });

      return { withdrawal: updatedWithdrawal, notificationToEmit };
    });

    if (updated.notificationToEmit) {
      emitRealtimeNotification([updated.notificationToEmit.userId], {
        id: updated.notificationToEmit.id,
        type: updated.notificationToEmit.type,
        title: updated.notificationToEmit.title,
        description: updated.notificationToEmit.description,
        href: updated.notificationToEmit.href,
      });
    }
    if (parsed.data.status === "COMPLETED" || parsed.data.status === "FAILED") {
      void notifyWithdrawalReceipt({
        userId: withdrawal.professionalId,
        withdrawalId: withdrawal.id,
        status: parsed.data.status === "COMPLETED" ? "COMPLETED" : "FAILED",
        amount: withdrawal.amount,
        destination: formatWithdrawalDestinationLabel(
          withdrawal.destinationType,
          withdrawal.destinationLabel,
        ),
        utr: updated.withdrawal.utr,
        failureReason: updated.withdrawal.failureReason,
      }).catch(() => undefined);
    }
    emitAdminOverviewUpdate();

    return NextResponse.json({ withdrawal: updated.withdrawal });
  } catch (error) {
    if (error instanceof Error && error.message === "VERIFIED_UTR_REQUIRED") {
      return NextResponse.json(
        { error: "A valid verified Bank/UPI UTR reference number is required to complete this withdrawal." },
        { status: 400 },
      );
    }
    if (
      error instanceof Error &&
      error.message === "Professional wallet reservation is no longer available."
    )
      return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
}
