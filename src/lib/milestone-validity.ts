import "server-only";
import { db } from "@/lib/db";
import {
  calculateMilestoneMoney,
  fundMilestoneFromWallet,
  releaseMilestoneToProfessional,
} from "@/lib/wallet-ledger";
import { getPlatformCommissionRate } from "@/lib/platform-settings";
import { notifyMilestonePayoutApproved } from "@/lib/marketplace-notifications";
import { emitRealtimeProjectUpdate } from "@/lib/realtime";
import { recomputeProjectProgress } from "@/lib/project-progress";

const FUNDED_NON_WALLET_STATUSES = new Set(["FUNDED", "ESCROW", "CAPTURED", "AUTHORIZED_ESCROW"]);
const SETTLEABLE_PAYMENT_STATUSES = new Set([
  "FUNDED",
  "ESCROW",
  "CAPTURED",
  "AUTHORIZED_ESCROW",
  "COMPLETED",
]);

export function validateMilestonePaymentForAutoRelease(
  milestoneId: number,
  payment: { id: number; provider: string; status: string } | null | undefined,
): { alreadyCompleted: boolean } {
  if (!payment) {
    throw new Error(`Milestone #${milestoneId} has no backing payment record; cannot release.`);
  }
  if (!SETTLEABLE_PAYMENT_STATUSES.has(payment.status)) {
    throw new Error(
      `Milestone #${milestoneId} payment status (${payment.status}) is not funded for release.`,
    );
  }
  if (payment.status === "COMPLETED") {
    return { alreadyCompleted: true };
  }
  if (payment.provider === "wallet" && payment.status !== "FUNDED") {
    throw new Error(`Wallet milestone payment #${payment.id} is not funded (${payment.status}).`);
  }
  if (payment.provider !== "wallet" && !FUNDED_NON_WALLET_STATUSES.has(payment.status)) {
    throw new Error(
      `External milestone payment #${payment.id} (${payment.provider}) is not funded (${payment.status}).`,
    );
  }
  return { alreadyCompleted: false };
}

/**
 * Checks for any milestones whose validity period has elapsed (now >= releaseAt),
 * verifies no active dispute is pending, and automatically releases funds to the professional.
 */
export async function processMilestoneValidityReleases(trackingId?: number) {
  try {
    const now = new Date();
    const candidateMilestones = await db.projectMilestone.findMany({
      where: {
        ...(trackingId ? { trackingId } : {}),
        validityDays: { gt: 0 },
        releaseAt: { lte: now },
        autoReleaseStatus: { in: ["PENDING", "PAUSED_DISPUTE"] },
      },
      include: {
        tracking: {
          select: {
            id: true,
            clientId: true,
            professionalId: true,
            job: { select: { title: true } },
          },
        },
        payment: true,
      },
      orderBy: { releaseAt: "asc" },
      take: 50,
    });

    if (candidateMilestones.length === 0) return { processed: 0 };

    let processedCount = 0;

    for (const milestone of candidateMilestones) {
      // 1. Check for any open/unresolved disputes on this project or milestone
      const openDispute = await db.projectDispute.findFirst({
        where: {
          trackingId: milestone.trackingId,
          status: { notIn: ["RESOLVED", "CLOSED"] },
          OR: [
            { milestoneId: milestone.id },
            { milestoneId: null },
          ],
        },
      });

      if (openDispute) {
        // A dispute is open! Stop payment release and do NOT debit client wallet until dispute is resolved.
        if (milestone.autoReleaseStatus !== "PAUSED_DISPUTE") {
          await db.projectMilestone.update({
            where: { id: milestone.id },
            data: { autoReleaseStatus: "PAUSED_DISPUTE" },
          }).catch(() => {});
        }
        continue;
      } else if (milestone.autoReleaseStatus === "PAUSED_DISPUTE") {
        // Dispute was resolved/closed! Reset milestone autoReleaseStatus to PENDING
        await db.projectMilestone.update({
          where: { id: milestone.id },
          data: { autoReleaseStatus: "PENDING" },
        }).catch(() => {});
        milestone.autoReleaseStatus = "PENDING";
      }

      // 2. Perform release in an isolated transaction
      try {
        const released = await db.$transaction(async (tx) => {
          const claim = await tx.projectMilestone.updateMany({
            where: {
              id: milestone.id,
              autoReleaseStatus: { in: ["PENDING", "PAUSED_DISPUTE"] },
            },
            data: {
              autoReleaseStatus: "PROCESSING",
            },
          });

          if (claim.count !== 1) return null;

          let payoutAmount = milestone.amount;
          let commissionAmount = 0;
          let clientChargeAmount = milestone.amount;

          const payment = milestone.payment;
          const { alreadyCompleted } = validateMilestonePaymentForAutoRelease(milestone.id, payment);

          if (!alreadyCompleted && payment) {
            const commissionRate = await getPlatformCommissionRate();
            const baseAmount = payment.baseAmount > 0 ? payment.baseAmount : milestone.amount;
            const money = calculateMilestoneMoney(baseAmount, commissionRate);
            payoutAmount = money.professionalPayoutAmount;
            commissionAmount = money.adminNetAmount;
            clientChargeAmount = payment.amount > 0 ? payment.amount : money.clientChargeAmount;

            // Settle funds into professional wallet idempotently for both wallet-escrow
            // and verified non-wallet (e.g. Razorpay) funded payments.
            await releaseMilestoneToProfessional(tx, {
              paymentId: payment.id,
              clientId: milestone.clientId,
              professionalId: milestone.professionalId,
              baseAmount,
              milestoneId: milestone.id,
              customCommissionRate: commissionRate,
            });

            await tx.payment.update({
              where: { id: payment.id },
              data: {
                status: "COMPLETED",
                capturedAt: payment.capturedAt ?? new Date(),
                professionalPayoutAmount: money.professionalPayoutAmount,
                commissionAmount: money.professionalFeeAmount,
                adminNetAmount: money.adminNetAmount,
              },
            });
          } else if (payment) {
            payoutAmount = payment.professionalPayoutAmount || milestone.amount;
            commissionAmount = payment.adminNetAmount ?? payment.commissionAmount ?? 0;
            clientChargeAmount = payment.amount || milestone.amount;
          }

          await tx.projectMilestone.update({
            where: { id: milestone.id },
            data: {
              autoReleaseStatus: "RELEASED",
              status: "APPROVED",
            },
          });

          const existingDisputePayout = await tx.projectTransaction.findFirst({
            where: {
              trackingId: milestone.trackingId,
              milestoneId: milestone.id,
              type: "DISPUTE_PAYOUT",
            },
            select: { id: true },
          });

          if (alreadyCompleted && existingDisputePayout) {
            // Milestone was already settled by dispute resolution — avoid overwriting
            // the pending row as an auto-release or inserting a duplicate payout row.
            await tx.projectTransaction.updateMany({
              where: {
                trackingId: milestone.trackingId,
                milestoneId: milestone.id,
                type: "WALLET_MILESTONE_PENDING_APPROVAL",
                status: "PENDING",
              },
              data: {
                status: "CANCELLED",
                description: `Superseded by dispute payout: ${milestone.title}`,
              },
            });
            return null;
          }

          const updatedPending = await tx.projectTransaction.updateMany({
            where: {
              trackingId: milestone.trackingId,
              milestoneId: milestone.id,
              type: "WALLET_MILESTONE_PENDING_APPROVAL",
              status: "PENDING",
            },
            data: {
              type: "WALLET_MILESTONE_RELEASED",
              status: "COMPLETED",
              description: `Milestone auto-released (${milestone.validityDays} days): ${milestone.title}`,
            },
          });

          const existingReleaseTx = await tx.projectTransaction.findFirst({
            where: {
              trackingId: milestone.trackingId,
              milestoneId: milestone.id,
              type: "WALLET_MILESTONE_RELEASED",
            },
            select: { id: true },
          });

          if (updatedPending.count === 0 && !existingReleaseTx && !alreadyCompleted) {
            await tx.projectTransaction.create({
              data: {
                trackingId: milestone.trackingId,
                milestoneId: milestone.id,
                clientId: milestone.clientId,
                professionalId: milestone.professionalId,
                amount: milestone.amount,
                currency: "INR",
                type: "WALLET_MILESTONE_RELEASED",
                status: "COMPLETED",
                description: `Milestone validity period ended (${milestone.validityDays} days). Auto-released: ${milestone.title}`,
              },
            });
          }

          if (!existingReleaseTx) {
            await tx.projectTimelineEvent.create({
              data: {
                trackingId: milestone.trackingId,
                actorId: milestone.professionalId,
                actorRole: "SYSTEM",
                type: "MILESTONE_PAID",
                title: "Milestone payment released",
                description: `Funds for milestone "${milestone.title}" have been automatically released to the professional following the ${milestone.validityDays}-day inspection validity period.`,
              },
            });
          }

          await recomputeProjectProgress(tx, milestone.trackingId);

          return {
            paymentId: payment?.id,
            payoutAmount,
            commissionAmount,
            clientChargeAmount,
          };
        });

        if (released) {
          processedCount++;

          // Send notification to professional and final receipt to client
          try {
            await notifyMilestonePayoutApproved({
              professionalId: milestone.professionalId,
              clientId: milestone.clientId,
              projectId: milestone.trackingId,
              milestoneTitle: milestone.title,
              payoutAmount: released.payoutAmount,
              platformEarnings: released.commissionAmount,
              jobTitle: milestone.tracking.job.title ?? undefined,
              paymentId: released.paymentId,
            });
          } catch (notifErr) {
            console.error("Failed to send milestone release notification:", notifErr);
          }

          // Emit realtime project update
          emitRealtimeProjectUpdate([milestone.clientId, milestone.professionalId], {
            projectId: milestone.trackingId,
          });
        }
      } catch (itemErr) {
        console.error(`Failed to release milestone #${milestone.id}:`, itemErr);
        // Reset from PROCESSING back to PENDING if failed
        await db.projectMilestone.updateMany({
          where: { id: milestone.id, autoReleaseStatus: "PROCESSING" },
          data: { autoReleaseStatus: "PENDING" },
        }).catch(() => {});
      }
    }

    return { processed: processedCount };
  } catch (error) {
    console.error("Error running processMilestoneValidityReleases:", error);
    return { processed: 0, error };
  }
}
