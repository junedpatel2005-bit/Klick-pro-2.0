import "server-only";
import type { Prisma } from "@generated/prisma/client";
import { formatWithdrawalDestinationLabel, notifyWithdrawalReceipt } from "@/lib/marketplace-notifications";

export type RazorpayPayoutWebhookInput = {
  eventId: string;
  eventName: string;
  payoutEntity: {
    id?: string;
    utr?: string;
    mode?: string;
    reference_id?: string;
    failure_reason?: string;
    error_description?: string;
  };
};

/**
 * Applies Razorpay payout lifecycle transitions (`payout.processed`, `payout.failed`,
 * `payout.reversed`) atomically inside a Prisma transaction without colliding on
 * unique `WalletTransaction.providerReference` constraints.
 */
export async function applyRazorpayPayoutWebhook(
  tx: Prisma.TransactionClient,
  input: RazorpayPayoutWebhookInput,
): Promise<Array<() => Promise<void>>> {
  const postCommitTasks: Array<() => Promise<void>> = [];
  const { payoutEntity, eventId, eventName } = input;
  if (!payoutEntity?.id) return postCommitTasks;

  const withdrawal = await tx.projectWithdrawal.findFirst({
    where: {
      OR: [
        { providerTransferId: payoutEntity.id },
        ...(payoutEntity.reference_id ? [{ providerTransferId: payoutEntity.reference_id }] : []),
      ],
    },
  });
  if (!withdrawal) return postCommitTasks;

  if (eventName === "payout.processed") {
    const finalUtr = payoutEntity.utr ?? withdrawal.utr;
    const claimedProcessed = await tx.projectWithdrawal.updateMany({
      where: { id: withdrawal.id, status: { in: ["PENDING", "PROCESSING"] } },
      data: {
        status: "COMPLETED",
        utr: finalUtr,
        payoutMode: payoutEntity.mode ?? withdrawal.payoutMode,
        processedAt: new Date(),
        failureReason: null,
      },
    });
    if (claimedProcessed.count === 1) {
      // If transitioning straight from PENDING without a prior debit, settle wallet balance safely.
      if (withdrawal.status === "PENDING") {
        const wallet = await tx.wallet.findUnique({
          where: { userId: withdrawal.professionalId },
          select: { id: true, balance: true, pendingBalance: true },
        });
        if (wallet) {
          const releasePending = Math.min(wallet.pendingBalance, withdrawal.amount);
          await tx.wallet.update({
            where: { id: wallet.id },
            data: {
              balance: { decrement: withdrawal.amount },
              ...(releasePending > 0 ? { pendingBalance: { decrement: releasePending } } : {}),
            },
          });
        }
      }
      await tx.walletTransaction.updateMany({
        where: {
          idempotencyKey: `payout-${withdrawal.id}`,
          status: { in: ["PENDING", "PROCESSING"] },
        },
        data: { status: "COMPLETED", providerReference: payoutEntity.id },
      });
      postCommitTasks.push(() =>
        notifyWithdrawalReceipt({
          userId: withdrawal.professionalId,
          withdrawalId: withdrawal.id,
          status: "COMPLETED",
          amount: withdrawal.amount,
          destination: formatWithdrawalDestinationLabel(
            withdrawal.destinationType,
            withdrawal.destinationLabel,
          ),
          utr: finalUtr,
        }),
      );
    }
    return postCommitTasks;
  }

  if (eventName === "payout.failed") {
    const failReason =
      payoutEntity.failure_reason ??
      payoutEntity.error_description ??
      "Payout failed on banking rails.";
    const claimedFailed = await tx.projectWithdrawal.updateMany({
      where: { id: withdrawal.id, status: { in: ["PENDING", "PROCESSING"] } },
      data: {
        status: "FAILED",
        failureReason: failReason,
      },
    });
    if (claimedFailed.count === 1) {
      if (withdrawal.status === "PROCESSING") {
        await tx.wallet.update({
          where: { userId: withdrawal.professionalId },
          data: { balance: { increment: withdrawal.amount } },
        });
      } else if (withdrawal.status === "PENDING") {
        await tx.wallet.updateMany({
          where: { userId: withdrawal.professionalId, pendingBalance: { gte: withdrawal.amount } },
          data: { pendingBalance: { decrement: withdrawal.amount } },
        });
      }
      await tx.walletTransaction.updateMany({
        where: { idempotencyKey: `payout-${withdrawal.id}` },
        data: { status: "FAILED" },
      });
      postCommitTasks.push(() =>
        notifyWithdrawalReceipt({
          userId: withdrawal.professionalId,
          withdrawalId: withdrawal.id,
          status: "FAILED",
          amount: withdrawal.amount,
          destination: formatWithdrawalDestinationLabel(
            withdrawal.destinationType,
            withdrawal.destinationLabel,
          ),
          failureReason: failReason,
        }),
      );
    }
    return postCommitTasks;
  }

  if (eventName === "payout.reversed") {
    const failReason =
      payoutEntity.failure_reason ??
      payoutEntity.error_description ??
      "Payout reversed by beneficiary bank / NPCI.";
    // Atomic COMPLETED -> REVERSED transition prevents duplicate refunds across webhooks.
    const claimedReversed = await tx.projectWithdrawal.updateMany({
      where: { id: withdrawal.id, status: "COMPLETED" },
      data: { status: "REVERSED", failureReason: failReason },
    });
    if (claimedReversed.count === 1) {
      const existingRefund = await tx.walletTransaction.findFirst({
        where: {
          OR: [
            { idempotencyKey: `reversal-${withdrawal.id}-${eventId}` },
            { idempotencyKey: { startsWith: `reversal-${withdrawal.id}-` } },
          ],
        },
        select: { id: true },
      });
      if (!existingRefund) {
        await tx.wallet.update({
          where: { userId: withdrawal.professionalId },
          data: { balance: { increment: withdrawal.amount } },
        });
        const userWallet = await tx.wallet.findUnique({
          where: { userId: withdrawal.professionalId },
        });
        if (userWallet) {
          await tx.walletTransaction.create({
            data: {
              walletId: userWallet.id,
              amount: withdrawal.amount,
              type: "REFUND",
              status: "COMPLETED",
              description: "Refund: Payout reversed by bank rails",
              idempotencyKey: `reversal-${withdrawal.id}-${eventId}`,
              // Unique reversal reference preserves the original payout debit's providerReference.
              providerReference: `${payoutEntity.id}:reversed:${eventId}`,
              metadataJson: JSON.stringify({
                payoutId: payoutEntity.id,
                reason: failReason,
                reversedAt: new Date().toISOString(),
              }),
            },
          });
        }
      }
      postCommitTasks.push(() =>
        notifyWithdrawalReceipt({
          userId: withdrawal.professionalId,
          withdrawalId: withdrawal.id,
          status: "FAILED",
          amount: withdrawal.amount,
          destination: formatWithdrawalDestinationLabel(
            withdrawal.destinationType,
            withdrawal.destinationLabel,
          ),
          failureReason: failReason,
        }),
      );
    }
  }

  return postCommitTasks;
}
