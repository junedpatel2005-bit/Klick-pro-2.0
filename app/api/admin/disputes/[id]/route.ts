import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/admin-auth";
import { notifyDisputeDecided, notifyDisputeResolved } from "@/lib/marketplace-notifications";
import {
  calculateMilestoneMoney,
  fundMilestoneFromWallet,
  refundDisputeToClient,
  releaseDisputeToProfessional,
  releaseMilestoneToProfessional,
  settlePartialDispute,
} from "@/lib/wallet-ledger";
import { getPlatformCommissionRate, getPlatformSetting } from "@/lib/platform-settings";
import { emitRealtimeProjectUpdate } from "@/lib/realtime";
import { processMilestoneValidityReleases } from "@/lib/milestone-validity";
import {
  isClientWinsRevisionDecision,
  resolveDisputePaymentNextStatus,
  validateDisputeSettlementState,
} from "@/lib/dispute-guards";

const patchSchema = z
  .object({
    status: z.enum(["OPEN", "RESOLVED", "WAITING_RESPONSE", "UNDER_ADMIN_REVIEW"]).optional(),
    decision: z.enum(["CLIENT_WINS", "PROFESSIONAL_WINS", "PARTIAL_SETTLEMENT"]).optional(),
    clientAction: z.enum(["REVISION", "REFUND"]).optional(),
    reason: z.string().trim().max(4000).optional(),
    refundAmount: z.number().int().min(0).optional(),
    payoutAmount: z.number().int().min(0).optional(),
    milestoneId: z.number().int().positive().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === "RESOLVED" && !data.decision) {
      ctx.addIssue({
        code: "custom",
        path: ["decision"],
        message: "A decision is required when resolving a dispute.",
      });
    }
    if (data.decision && (!data.reason || data.reason.trim().length === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "A resolution reason is required when deciding a dispute.",
      });
    }
    if (!data.status && !data.decision) {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: "Provide a valid dispute status or decision.",
      });
    }
  });

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return auth.response;
  const adminSession = auth.session;

  const { id } = await params;
  const disputeId = Number(id);
  if (!Number.isInteger(disputeId) || disputeId < 1)
    return NextResponse.json({ error: "Invalid dispute ID." }, { status: 400 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      { error: firstIssue?.message || "Invalid dispute update." },
      { status: 400 },
    );
  }

  try {
    const dispute = await db.projectDispute.findUnique({
      where: { id: disputeId },
    });
    if (!dispute) return NextResponse.json({ error: "Dispute not found." }, { status: 404 });

    const tracking = await db.projectTracking.findUnique({
      where: { id: dispute.trackingId },
      select: { id: true, jobId: true },
    });
    const job = tracking
      ? await db.clientJob.findUnique({ where: { id: tracking.jobId }, select: { title: true } })
      : null;

    const { decision, reason, refundAmount, payoutAmount, milestoneId } = parsed.data;

    if (decision) {
      if (dispute.status === "RESOLVED")
        return NextResponse.json(
          { error: "This dispute has already been resolved." },
          { status: 409 },
        );

      // Find candidate milestone and payment associated with the project/dispute
      let targetMilestoneId = milestoneId ?? dispute.milestoneId;
      if (!targetMilestoneId) {
        const candidateMilestone = await db.projectMilestone.findFirst({
          where: {
            trackingId: dispute.trackingId,
            status: { in: ["AWAITING_CLIENT_REVIEW", "IN_PROGRESS", "REVISION_REQUESTED"] },
          },
          orderBy: { id: "asc" },
        });
        if (candidateMilestone) {
          targetMilestoneId = candidateMilestone.id;
        } else {
          const firstUnfinished = await db.projectMilestone.findFirst({
            where: {
              trackingId: dispute.trackingId,
              status: { notIn: ["APPROVED", "COMPLETED", "CANCELLED"] },
            },
            orderBy: { id: "asc" },
          });
          if (firstUnfinished) {
            targetMilestoneId = firstUnfinished.id;
          }
        }
      }

      const milestone = targetMilestoneId
        ? await db.projectMilestone.findFirst({
            where: { id: targetMilestoneId, trackingId: dispute.trackingId },
          })
        : null;
      if (targetMilestoneId && !milestone) {
        return NextResponse.json(
          { error: "Target milestone does not belong to this project." },
          { status: 400 },
        );
      }

      const payment = targetMilestoneId
        ? await db.payment.findFirst({
            where: {
              projectTrackingId: dispute.trackingId,
              milestoneId: targetMilestoneId,
            },
          })
        : await db.payment.findFirst({
            where: {
              projectTrackingId: dispute.trackingId,
              status: { in: ["FUNDED", "PENDING"] },
            },
            orderBy: { createdAt: "desc" },
          });

      const isFunded = payment?.status === "FUNDED";
      const escrowBalance = isFunded ? (payment?.amount ?? 0) : 0;

      const isClientWinsRevision = isClientWinsRevisionDecision({
        decision,
        clientAction: parsed.data.clientAction,
        issueType: dispute.issueType,
        refundAmount,
      });

      const settlementCheck = validateDisputeSettlementState({
        decision,
        isRevision: isClientWinsRevision,
        paymentStatus: payment?.status,
        milestoneAutoReleaseStatus: milestone?.autoReleaseStatus,
        refundAmount,
        payoutAmount,
        escrowBalance,
      });
      if (!settlementCheck.ok) {
        return NextResponse.json({ error: settlementCheck.error }, { status: settlementCheck.status });
      }

      const updatedDispute = await db.$transaction(async (tx) => {
        const claimedDispute = await tx.projectDispute.updateMany({
          where: { id: disputeId, status: { not: "RESOLVED" } },
          data: { status: "RESOLVED" },
        });
        if (claimedDispute.count !== 1) {
          throw new Error("DISPUTE_ALREADY_RESOLVED");
        }

        // Reset any paused milestone validity holds as the dispute is being decided
        await tx.projectMilestone.updateMany({
          where: {
            trackingId: dispute.trackingId,
            autoReleaseStatus: "PAUSED_DISPUTE",
          },
          data: {
            autoReleaseStatus: "PENDING",
          },
        });

        if (decision === "CLIENT_WINS") {
          const isRevision = isClientWinsRevision;

          let finalRefund = 0;

          if (isRevision && targetMilestoneId) {
            // Client won work dispute: professional is instructed to revise and deliver updated work
            await tx.projectMilestone.updateMany({
              where: { id: targetMilestoneId, trackingId: dispute.trackingId },
              data: { status: "REVISION_REQUESTED" },
            });
            await tx.projectTracking.update({
              where: { id: dispute.trackingId },
              data: {
                status: "IN_PROGRESS",
                currentStage: "Revision Required from Professional",
              },
            });
            await tx.projectTimelineEvent.create({
              data: {
                trackingId: dispute.trackingId,
                actorId: adminSession.userId,
                actorRole: "ADMIN",
                milestoneId: targetMilestoneId,
                type: "REVISION_REQUESTED",
                title: "Dispute decided · Professional Revision Required",
                description: `Admin decided case #${disputeId} in favor of client. Professional must submit revised deliverables for milestone #${targetMilestoneId}.${reason ? ` Instructions: ${reason}` : ""}`,
              },
            });
          } else {
            // Refund flow: return escrow to client wallet and cancel milestone
            finalRefund = isFunded
              ? refundAmount != null && refundAmount > 0
                ? Math.min(refundAmount, escrowBalance)
                : escrowBalance
              : 0;

            if (finalRefund > 0) {
              if (payment && isFunded) {
                const claimedEscrow = await tx.payment.updateMany({
                  where: { id: payment.id, status: "FUNDED" },
                  data: { status: "REFUNDED" },
                });
                if (claimedEscrow.count !== 1) throw new Error("DISPUTE_ESCROW_ALREADY_SETTLED");
              }
              await refundDisputeToClient(tx, {
                disputeId,
                paymentId: payment?.id,
                clientId: dispute.clientId,
                amount: finalRefund,
                reason: reason || "Dispute decided in favor of client (Full Refund)",
              });
            }

            if (payment) {
              const nextPaymentStatus = resolveDisputePaymentNextStatus(payment.status, isFunded);
              if (nextPaymentStatus) {
                await tx.payment.update({
                  where: { id: payment.id },
                  data: { status: nextPaymentStatus },
                });
              }
            }

            if (targetMilestoneId) {
              await tx.projectMilestone.updateMany({
                where: { id: targetMilestoneId, trackingId: dispute.trackingId },
                data: { status: "CANCELLED", autoReleaseStatus: "RELEASED" },
              });
              await tx.projectTransaction.updateMany({
                where: {
                  trackingId: dispute.trackingId,
                  milestoneId: targetMilestoneId,
                  type: { in: ["WALLET_MILESTONE_PENDING_APPROVAL", "WALLET_MILESTONE_FUNDED"] },
                },
                data: {
                  status: "REFUNDED",
                  description: `Refunded to client wallet after dispute #${disputeId}`,
                },
              });

              const nextMilestone = await tx.projectMilestone.findFirst({
                where: {
                  trackingId: dispute.trackingId,
                  id: { not: targetMilestoneId },
                  status: { notIn: ["APPROVED", "COMPLETED", "CANCELLED"] },
                },
                orderBy: { id: "asc" },
              });
              if (nextMilestone) {
                await tx.projectMilestone.update({
                  where: { id: nextMilestone.id },
                  data: { status: "IN_PROGRESS" },
                });
                await tx.projectTracking.update({
                  where: { id: dispute.trackingId },
                  data: { status: "IN_PROGRESS", currentStage: nextMilestone.title },
                });
              } else {
                const remainingActive = await tx.projectMilestone.count({
                  where: {
                    trackingId: dispute.trackingId,
                    status: { notIn: ["APPROVED", "COMPLETED", "CANCELLED"] },
                  },
                });
                if (remainingActive === 0) {
                  await tx.projectTracking.update({
                    where: { id: dispute.trackingId },
                    data: {
                      status: "CLOSED",
                      currentStage: "Closed (Refunded)",
                      completedAt: new Date(),
                    },
                  });
                }
              }
            }

            await tx.projectTimelineEvent.create({
              data: {
                trackingId: dispute.trackingId,
                actorId: adminSession.userId,
                actorRole: "ADMIN",
                type: "DISPUTE_RESOLVED",
                title: "Dispute decided · Client Wins (Refund Issued)",
                description: `Admin decided case #${disputeId} in favor of client. Refund: ₹${finalRefund.toLocaleString("en-IN")}.${reason ? ` Note: ${reason}` : ""}`,
              },
            });
          }

          const record = await tx.projectDispute.update({
            where: { id: disputeId },
            data: {
              status: "RESOLVED",
              decision: "CLIENT_WINS",
              decisionReason:
                reason ||
                (isRevision
                  ? "Admin decided in favor of client. Professional instructed to submit required revisions."
                  : isFunded
                    ? "Admin decided in favor of client. Full escrow refund issued."
                    : "Admin decided in favor of client. Unfunded milestone cancelled."),
              refundAmount: isRevision ? 0 : finalRefund,
              payoutAmount: 0,
              decisionAt: new Date(),
              decidedBy: adminSession.userId,
            },
          });

          return record;
        } else if (decision === "PROFESSIONAL_WINS") {
          const defaultPayout =
            payment?.professionalPayoutAmount || payment?.baseAmount || escrowBalance;
          let finalPayout = isFunded
            ? payoutAmount != null && payoutAmount > 0
              ? Math.min(payoutAmount, defaultPayout)
              : defaultPayout
            : 0;

          let resolvedPayment = payment;
          let milestoneFullyPaid = isFunded && finalPayout > 0;

          if (finalPayout > 0 && isFunded) {
            if (payment) {
              const claimedEscrow = await tx.payment.updateMany({
                where: { id: payment.id, status: "FUNDED" },
                data: { status: "COMPLETED" },
              });
              if (claimedEscrow.count !== 1) throw new Error("DISPUTE_ESCROW_ALREADY_SETTLED");
            }
            await releaseDisputeToProfessional(tx, {
              disputeId,
              paymentId: payment?.id,
              professionalId: dispute.professionalId,
              amount: finalPayout,
              reason: reason || "Dispute decided in favor of professional (Payment Released)",
            });
            if (resolvedPayment) {
              resolvedPayment = await tx.payment.update({
                where: { id: resolvedPayment.id },
                data: {
                  status: "COMPLETED",
                  professionalPayoutAmount: finalPayout,
                  capturedAt: resolvedPayment.capturedAt || new Date(),
                },
              });
            }
          } else if (targetMilestoneId && milestone && !isFunded) {
            // Milestone is NOT funded! Check if client has sufficient wallet balance to pay professional immediately
            const commissionRate = await getPlatformCommissionRate();
            const money = calculateMilestoneMoney(milestone.amount, commissionRate);
            const clientWallet = await tx.wallet.findUnique({
              where: { userId: dispute.clientId },
            });
            if (clientWallet && clientWallet.balance >= money.clientChargeAmount) {
              resolvedPayment = await tx.payment.upsert({
                where: { milestoneId: milestone.id },
                create: {
                  clientId: dispute.clientId,
                  professionalId: dispute.professionalId,
                  jobId: tracking?.jobId,
                  amount: money.clientChargeAmount,
                  baseAmount: money.baseAmount,
                  clientFeeAmount: money.clientFeeAmount,
                  professionalPayoutAmount: money.professionalPayoutAmount,
                  adminNetAmount: money.adminNetAmount,
                  commissionAmount: money.professionalFeeAmount,
                  currency: "INR",
                  provider: "wallet",
                  projectTrackingId: dispute.trackingId,
                  milestoneId: milestone.id,
                  status: "PENDING",
                  capturedAt: new Date(),
                  idempotencyKey: `dispute-${disputeId}-milestone-${milestone.id}`,
                },
                update: {},
              });
              await fundMilestoneFromWallet(tx, {
                paymentId: resolvedPayment.id,
                clientId: dispute.clientId,
                professionalId: dispute.professionalId,
                baseAmount: milestone.amount,
                milestoneId: milestone.id,
                customCommissionRate: commissionRate,
              });
              await releaseMilestoneToProfessional(tx, {
                paymentId: resolvedPayment.id,
                clientId: dispute.clientId,
                professionalId: dispute.professionalId,
                baseAmount: milestone.amount,
                milestoneId: milestone.id,
                customCommissionRate: commissionRate,
              });
              resolvedPayment = await tx.payment.update({
                where: { id: resolvedPayment.id },
                data: {
                  status: "COMPLETED",
                  capturedAt: new Date(),
                },
              });
              finalPayout = money.professionalPayoutAmount;
              milestoneFullyPaid = true;
            } else {
              // Client does not have sufficient wallet balance yet.
              // Keep milestone payable (AWAITING_CLIENT_REVIEW) so client is prompted with the payment popup
              finalPayout = money.professionalPayoutAmount;
              milestoneFullyPaid = false;
            }
          }

          if (resolvedPayment && milestoneFullyPaid) {
            await tx.invoice.upsert({
              where: { paymentId: resolvedPayment.id },
              create: {
                invoiceNumber: `INV-${new Date().getFullYear()}-${String(resolvedPayment.id).padStart(6, "0")}`,
                paymentId: resolvedPayment.id,
                clientId: dispute.clientId,
                professionalId: dispute.professionalId,
                amount: resolvedPayment.amount,
                commissionAmount: resolvedPayment.commissionAmount ?? 0,
                netAmount: finalPayout,
                currency: "INR",
              },
              update: {
                netAmount: finalPayout,
              },
            });
          }

          if (targetMilestoneId) {
            if (milestoneFullyPaid) {
              // Only mark approved and advance if payment was actually completed
              await tx.projectMilestone.updateMany({
                where: { id: targetMilestoneId, trackingId: dispute.trackingId },
                data: {
                  status: "APPROVED",
                  approvedAt: new Date(),
                  autoReleaseStatus: "RELEASED",
                },
              });

              const nextMilestone = await tx.projectMilestone.findFirst({
                where: {
                  trackingId: dispute.trackingId,
                  id: { not: targetMilestoneId },
                  status: { notIn: ["APPROVED", "COMPLETED", "CANCELLED"] },
                },
                orderBy: { id: "asc" },
              });
              if (nextMilestone) {
                await tx.projectMilestone.update({
                  where: { id: nextMilestone.id },
                  data: { status: "IN_PROGRESS" },
                });
                await tx.projectTracking.update({
                  where: { id: dispute.trackingId },
                  data: { status: "IN_PROGRESS", currentStage: nextMilestone.title },
                });
              } else {
                const remainingUnapproved = await tx.projectMilestone.count({
                  where: {
                    trackingId: dispute.trackingId,
                    status: { notIn: ["APPROVED", "COMPLETED", "CANCELLED"] },
                  },
                });
                if (remainingUnapproved === 0) {
                  await tx.projectTracking.update({
                    where: { id: dispute.trackingId },
                    data: { currentStage: null },
                  });
                }
              }
            } else {
              // Payment is still required from client.
              // Put milestone in AWAITING_CLIENT_REVIEW so client can pay using the milestone payment popup
              await tx.projectMilestone.update({
                where: { id: targetMilestoneId },
                data: { status: "AWAITING_CLIENT_REVIEW" },
              });
              await tx.projectTracking.update({
                where: { id: dispute.trackingId },
                data: { status: "IN_PROGRESS", currentStage: milestone?.title ?? null },
              });
            }
          }

          if (finalPayout > 0) {
            if (targetMilestoneId) {
              await tx.projectTransaction.updateMany({
                where: {
                  trackingId: dispute.trackingId,
                  milestoneId: targetMilestoneId,
                  type: "WALLET_MILESTONE_PENDING_APPROVAL",
                },
                data: {
                  type: "DISPUTE_PAYOUT",
                  status: "COMPLETED",
                  amount: finalPayout,
                  description: `Dispute resolved: Payment of ₹${finalPayout.toLocaleString("en-IN")} released to professional${milestone ? ` for milestone "${milestone.title}"` : ""}`,
                },
              });
            }
            const existingDisputeTx = targetMilestoneId
              ? await tx.projectTransaction.findFirst({
                  where: {
                    trackingId: dispute.trackingId,
                    milestoneId: targetMilestoneId,
                    type: "DISPUTE_PAYOUT",
                  },
                  select: { id: true },
                })
              : null;
            if (!existingDisputeTx) {
              await tx.projectTransaction.create({
                data: {
                  trackingId: dispute.trackingId,
                  milestoneId: targetMilestoneId ?? null,
                  clientId: dispute.clientId,
                  professionalId: dispute.professionalId,
                  amount: finalPayout,
                  currency: "INR",
                  type: "DISPUTE_PAYOUT",
                  status: "COMPLETED",
                  description: `Dispute resolved: Payment of ₹${finalPayout.toLocaleString("en-IN")} released to professional${milestone ? ` for milestone "${milestone.title}"` : ""}`,
                },
              });
            }
          }

          const record = await tx.projectDispute.update({
            where: { id: disputeId },
            data: {
              status: "RESOLVED",
              decision: "PROFESSIONAL_WINS",
              decisionReason:
                reason ||
                (isFunded
                  ? "Admin decided in favor of professional. Payment released."
                  : "Admin decided in favor of professional. Milestone approved."),
              refundAmount: 0,
              payoutAmount: finalPayout,
              decisionAt: new Date(),
              decidedBy: adminSession.userId,
            },
          });

          await tx.projectTimelineEvent.create({
            data: {
              trackingId: dispute.trackingId,
              actorId: adminSession.userId,
              actorRole: "ADMIN",
              type: "DISPUTE_RESOLVED",
              title: "Dispute decided · Professional Wins",
              description: isFunded
                ? `Admin decided case #${disputeId} in favor of professional. Payout released: ₹${finalPayout.toLocaleString("en-IN")}.${reason ? ` Note: ${reason}` : ""}`
                : `Admin decided case #${disputeId} in favor of professional. Milestone approved.${reason ? ` Note: ${reason}` : ""}`,
            },
          });

          return record;
        } else {
          // PARTIAL_SETTLEMENT
          const finalRefund = refundAmount ?? 0;
          const finalPayout = payoutAmount ?? 0;

          if (payment && isFunded) {
            const claimedEscrow = await tx.payment.updateMany({
              where: { id: payment.id, status: "FUNDED" },
              data: { status: "COMPLETED" },
            });
            if (claimedEscrow.count !== 1) throw new Error("DISPUTE_ESCROW_ALREADY_SETTLED");
          }

          await settlePartialDispute(tx, {
            disputeId,
            paymentId: payment?.id,
            clientId: dispute.clientId,
            professionalId: dispute.professionalId,
            refundAmount: finalRefund,
            payoutAmount: finalPayout,
            reason: reason || "Admin partial dispute settlement",
          });

          let resolvedPayment = payment;
          if (resolvedPayment) {
            resolvedPayment = await tx.payment.update({
              where: { id: resolvedPayment.id },
              data: {
                status: "COMPLETED",
                professionalPayoutAmount: finalPayout,
                capturedAt: resolvedPayment.capturedAt || new Date(),
              },
            });
          } else if (targetMilestoneId && milestone && finalPayout > 0) {
            resolvedPayment = await tx.payment.create({
              data: {
                clientId: dispute.clientId,
                professionalId: dispute.professionalId,
                jobId: tracking?.jobId,
                amount: milestone.amount,
                baseAmount: milestone.amount,
                clientFeeAmount: 0,
                professionalPayoutAmount: finalPayout,
                adminNetAmount: 0,
                commissionAmount: 0,
                currency: "INR",
                provider: "wallet",
                projectTrackingId: dispute.trackingId,
                milestoneId: milestone.id,
                status: "COMPLETED",
                capturedAt: new Date(),
                idempotencyKey: `dispute-${disputeId}-milestone-${milestone.id}`,
              },
            });
          }

          if (resolvedPayment) {
            await tx.invoice.upsert({
              where: { paymentId: resolvedPayment.id },
              create: {
                invoiceNumber: `INV-${new Date().getFullYear()}-${String(resolvedPayment.id).padStart(6, "0")}`,
                paymentId: resolvedPayment.id,
                clientId: dispute.clientId,
                professionalId: dispute.professionalId,
                amount: resolvedPayment.amount,
                commissionAmount: resolvedPayment.commissionAmount ?? 0,
                netAmount: finalPayout,
                currency: "INR",
              },
              update: {
                netAmount: finalPayout,
              },
            });
          }

          if (targetMilestoneId) {
            await tx.projectMilestone.updateMany({
              where: { id: targetMilestoneId, trackingId: dispute.trackingId },
              data: {
                status: "APPROVED",
                approvedAt: new Date(),
                autoReleaseStatus: "RELEASED",
              },
            });

            const nextMilestone = await tx.projectMilestone.findFirst({
              where: {
                trackingId: dispute.trackingId,
                id: { not: targetMilestoneId },
                status: { notIn: ["APPROVED", "COMPLETED", "CANCELLED"] },
              },
              orderBy: { id: "asc" },
            });
            if (nextMilestone) {
              await tx.projectMilestone.update({
                where: { id: nextMilestone.id },
                data: { status: "IN_PROGRESS" },
              });
              await tx.projectTracking.update({
                where: { id: dispute.trackingId },
                data: { status: "IN_PROGRESS", currentStage: nextMilestone.title },
              });
            } else {
              const remainingUnapproved = await tx.projectMilestone.count({
                where: {
                  trackingId: dispute.trackingId,
                  status: { notIn: ["APPROVED", "COMPLETED", "CANCELLED"] },
                },
              });
              if (remainingUnapproved === 0) {
                await tx.projectTracking.update({
                  where: { id: dispute.trackingId },
                  data: { currentStage: null },
                });
              }
            }
          }

          if (finalPayout > 0) {
            if (targetMilestoneId) {
              await tx.projectTransaction.updateMany({
                where: {
                  trackingId: dispute.trackingId,
                  milestoneId: targetMilestoneId,
                  type: "WALLET_MILESTONE_PENDING_APPROVAL",
                },
                data: {
                  type: "DISPUTE_PAYOUT",
                  status: "COMPLETED",
                  amount: finalPayout,
                  description: `Dispute partial settlement: ₹${finalPayout.toLocaleString("en-IN")} released to professional${milestone ? ` for milestone "${milestone.title}"` : ""}`,
                },
              });
            }
            const existingPartialTx = targetMilestoneId
              ? await tx.projectTransaction.findFirst({
                  where: {
                    trackingId: dispute.trackingId,
                    milestoneId: targetMilestoneId,
                    type: "DISPUTE_PAYOUT",
                  },
                  select: { id: true },
                })
              : null;
            if (!existingPartialTx) {
              await tx.projectTransaction.create({
                data: {
                  trackingId: dispute.trackingId,
                  milestoneId: targetMilestoneId ?? null,
                  clientId: dispute.clientId,
                  professionalId: dispute.professionalId,
                  amount: finalPayout,
                  currency: "INR",
                  type: "DISPUTE_PAYOUT",
                  status: "COMPLETED",
                  description: `Dispute partial settlement: ₹${finalPayout.toLocaleString("en-IN")} released to professional${milestone ? ` for milestone "${milestone.title}"` : ""}`,
                },
              });
            }
          }

          const record = await tx.projectDispute.update({
            where: { id: disputeId },
            data: {
              status: "RESOLVED",
              decision: "PARTIAL_SETTLEMENT",
              decisionReason: reason || "Partial settlement split executed by admin.",
              refundAmount: finalRefund,
              payoutAmount: finalPayout,
              decisionAt: new Date(),
              decidedBy: adminSession.userId,
            },
          });

          await tx.projectTimelineEvent.create({
            data: {
              trackingId: dispute.trackingId,
              actorId: adminSession.userId,
              actorRole: "ADMIN",
              type: "DISPUTE_RESOLVED",
              title: "Dispute decided · Partial Settlement",
              description: `Admin settled case #${disputeId}: ₹${finalRefund.toLocaleString("en-IN")} refunded to client, ₹${finalPayout.toLocaleString("en-IN")} released to professional.${reason ? ` Note: ${reason}` : ""}`,
            },
          });

          return record;
        }
      });

      await notifyDisputeDecided({
        disputeId,
        trackingId: dispute.trackingId,
        jobTitle: job?.title ?? null,
        clientId: dispute.clientId,
        professionalId: dispute.professionalId,
        decision,
        clientAction: decision === "CLIENT_WINS" ? (isClientWinsRevision ? "REVISION" : "REFUND") : undefined,
        refundAmount: updatedDispute.refundAmount ?? 0,
        payoutAmount: updatedDispute.payoutAmount ?? 0,
        reason: updatedDispute.decisionReason ?? undefined,
      });

      emitRealtimeProjectUpdate([dispute.clientId, dispute.professionalId], {
        projectId: dispute.trackingId,
      });
      await processMilestoneValidityReleases(dispute.trackingId).catch(() => {});
      return NextResponse.json({ dispute: updatedDispute });
    }

    // Status toggle without decision (reopening or moving through review states only)
    const nextStatus = parsed.data.status;
    if (!nextStatus || nextStatus === "RESOLVED") {
      return NextResponse.json(
        { error: "A decision and reason are required to resolve a dispute." },
        { status: 400 },
      );
    }
    const updated = await db.projectDispute.update({
      where: { id: disputeId },
      data: { status: nextStatus },
    });

    await notifyDisputeResolved({
      trackingId: dispute.trackingId,
      jobTitle: job?.title ?? null,
      status: "OPEN",
      clientId: dispute.clientId,
      professionalId: dispute.professionalId,
    });

    emitRealtimeProjectUpdate([dispute.clientId, dispute.professionalId], {
      projectId: dispute.trackingId,
    });
    return NextResponse.json({ dispute: updated });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "DISPUTE_ALREADY_RESOLVED" ||
        error.message === "DISPUTE_ESCROW_ALREADY_SETTLED")
    ) {
      return NextResponse.json(
        { error: "This dispute has already been resolved or settled." },
        { status: 409 },
      );
    }
    console.error("admin.dispute.adjudicate.failed", error);
    return NextResponse.json({ error: "Unable to update dispute." }, { status: 500 });
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const disputeId = Number(id);
  if (!Number.isInteger(disputeId) || disputeId < 1)
    return NextResponse.json({ error: "Invalid dispute ID." }, { status: 400 });

  const dispute = await db.projectDispute.findUnique({
    where: { id: disputeId },
  });
  if (!dispute) return NextResponse.json({ error: "Dispute not found." }, { status: 404 });

  const messages = await db.projectDisputeMessage.findMany({
    where: { disputeId },
    orderBy: { createdAt: "asc" },
  });

  const tracking = await db.projectTracking.findUnique({ where: { id: dispute.trackingId } });

  const [
    client,
    professional,
    job,
    milestones,
    paid,
    payments,
    disputeCount,
    workUploads,
    clientWallet,
  ] = await Promise.all([
    db.user.findUnique({
      where: { id: dispute.clientId },
      select: { id: true, firstName: true, lastName: true, email: true },
    }),
    db.user.findUnique({
      where: { id: dispute.professionalId },
      select: { id: true, firstName: true, lastName: true, email: true },
    }),
    tracking
      ? db.clientJob.findUnique({
          where: { id: tracking.jobId },
          select: { id: true, title: true },
        })
      : Promise.resolve(null),
    tracking
      ? db.projectMilestone.findMany({
          where: { trackingId: tracking.id },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            title: true,
            amount: true,
            status: true,
            dueDate: true,
            description: true,
            submittedAt: true,
            approvedAt: true,
            validityDays: true,
            releaseAt: true,
            autoReleaseStatus: true,
          },
        })
      : Promise.resolve([]),
    tracking
      ? db.projectTransaction.aggregate({
          where: { trackingId: tracking.id, status: "COMPLETED" },
          _sum: { amount: true },
        })
      : Promise.resolve({ _sum: { amount: null } }),
    tracking
      ? db.payment.findMany({
          where: { projectTrackingId: tracking.id },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            amount: true,
            baseAmount: true,
            professionalPayoutAmount: true,
            status: true,
            milestoneId: true,
            provider: true,
            capturedAt: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
    db.projectDispute.count({
      where: { trackingId: dispute.trackingId },
    }),
    tracking
      ? db.projectWorkUpload.findMany({
          where: { trackingId: tracking.id },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            milestoneId: true,
            roundNumber: true,
            title: true,
            note: true,
            fileName: true,
            fileUrl: true,
            filesJson: true,
            createdAt: true,
            status: true,
          },
        })
      : Promise.resolve([]),
    db.wallet.findUnique({
      where: { userId: dispute.clientId },
      select: { balance: true },
    }),
  ]);

  const approvedMilestones = milestones.filter((item) => item.status === "APPROVED");
  const completedMilestones = approvedMilestones.length;
  const milestoneTotal = milestones.reduce((total, item) => total + item.amount, 0);
  const approvedTotal = approvedMilestones.reduce((total, item) => total + item.amount, 0);
  const paidAmount = paid._sum.amount ?? 0;
  const inEscrow = payments
    .filter((p) => p.status === "FUNDED")
    .reduce((sum, p) => sum + p.amount, 0);

  let evidence: {
    id?: number;
    name: string;
    url: string;
    mimeType?: string;
    sizeBytes?: number;
  }[] = [];
  try {
    if (dispute.attachmentsJson) evidence = JSON.parse(dispute.attachmentsJson);
  } catch (err) {
    void err;
  }

  let responseEvidence: {
    id?: number;
    name: string;
    url: string;
    mimeType?: string;
    sizeBytes?: number;
  }[] = [];
  try {
    if (dispute.responseAttachmentsJson)
      responseEvidence = JSON.parse(dispute.responseAttachmentsJson);
  } catch (err) {
    void err;
  }

  const clientFullName = client ? `${client.firstName} ${client.lastName}`.trim() : "Client";
  const professionalFullName = professional
    ? `${professional.firstName} ${professional.lastName}`.trim()
    : "Professional";
  const formattedMessages = messages.map((m) => ({
    ...m,
    senderName:
      m.senderRole === "ADMIN"
        ? "Klick-Pro Dispute Team (Admin)"
        : m.senderId === dispute.clientId || m.senderRole === "CLIENT"
          ? clientFullName
          : professionalFullName,
  }));

  const rawDisputeLimit = parseInt(await getPlatformSetting("dispute_limit", "5"), 10);
  const disputeLimit =
    Number.isInteger(rawDisputeLimit) && rawDisputeLimit >= 1 ? rawDisputeLimit : 5;

  return NextResponse.json({
    dispute: {
      ...dispute,
      evidence,
      responseEvidence,
    },
    disputeCount,
    disputeLimit,
    messages: formattedMessages,
    client,
    professional,
    job,
    project: tracking
      ? {
          id: tracking.id,
          status: tracking.status,
          progress: tracking.progress,
          currentStage: tracking.currentStage,
          startedAt: tracking.startedAt,
          completedAt: tracking.completedAt,
        }
      : null,
    milestones,
    payments,
    workUploads,
    clientWalletBalance: clientWallet?.balance ?? 0,
    milestoneSummary: { completed: completedMilestones, total: milestones.length },
    financial: {
      milestoneTotal,
      paidAmount,
      inEscrow,
      remainingAmount: Math.max(milestoneTotal - paidAmount, 0),
      approvedTotal,
      unpaidApproved: Math.max(approvedTotal - paidAmount, 0),
    },
  });
}
