export type DisputeDecisionType = "CLIENT_WINS" | "PROFESSIONAL_WINS" | "PARTIAL_SETTLEMENT";

const REVISION_ISSUE_TYPES = new Set([
  "QUALITY_OF_WORK",
  "MISSED_DEADLINE",
  "SCOPE_DISAGREEMENT",
  "POOR_QUALITY",
]);

/**
 * Determines whether a CLIENT_WINS dispute ruling instructs a revision
 * instead of issuing an escrow refund/cancellation.
 */
export function isClientWinsRevisionDecision(input: {
  decision: DisputeDecisionType;
  clientAction?: "REVISION" | "REFUND";
  issueType: string;
  refundAmount?: number | null;
}): boolean {
  if (input.decision !== "CLIENT_WINS") return false;
  if (input.clientAction === "REVISION") return true;
  if (input.clientAction === "REFUND") return false;
  return (
    REVISION_ISSUE_TYPES.has(input.issueType) && (!input.refundAmount || input.refundAmount === 0)
  );
}

export type DisputeSettlementValidationResult =
  | { ok: true }
  | { ok: false; status: 400 | 409; error: string };

/**
 * Pure state-machine guard for dispute adjudication (QA-015, QA-016).
 * Blocks refunding or partially splitting already-released payments,
 * blocks partial settlements on unfunded milestones, and rejects zero-amount splits.
 */
export function validateDisputeSettlementState(input: {
  decision: DisputeDecisionType;
  isRevision: boolean;
  paymentStatus?: string | null;
  milestoneAutoReleaseStatus?: string | null;
  refundAmount?: number | null;
  payoutAmount?: number | null;
  escrowBalance: number;
}): DisputeSettlementValidationResult {
  const isFunded = input.paymentStatus === "FUNDED";
  const isAlreadyReleased =
    input.paymentStatus === "COMPLETED" || input.milestoneAutoReleaseStatus === "RELEASED";

  if (input.decision === "CLIENT_WINS" && !input.isRevision && isAlreadyReleased) {
    return {
      ok: false,
      status: 409,
      error:
        "This milestone payment has already been released to the professional. A refund cannot be issued via dispute resolution without a separate payout reversal.",
    };
  }

  if (input.decision === "PARTIAL_SETTLEMENT") {
    if (!isFunded) {
      return {
        ok: false,
        status: isAlreadyReleased ? 409 : 400,
        error: isAlreadyReleased
          ? "Cannot execute partial escrow settlement because this milestone payment has already been released."
          : "Cannot execute partial escrow settlement on an unfunded milestone.",
      };
    }
    const requestedTotal = (input.refundAmount ?? 0) + (input.payoutAmount ?? 0);
    if (requestedTotal <= 0) {
      return {
        ok: false,
        status: 400,
        error: "Enter a refund and/or payout amount greater than ₹0 for partial settlement.",
      };
    }
    if (requestedTotal > input.escrowBalance) {
      return {
        ok: false,
        status: 400,
        error: `Total split (₹${requestedTotal.toLocaleString("en-IN")}) exceeds the funded escrow amount (₹${input.escrowBalance.toLocaleString("en-IN")}).`,
      };
    }
  }

  return { ok: true };
}

/**
 * Ensures an already-COMPLETED payment is never downgraded to CANCELLED or REFUNDED
 * by a dispute refund/cancellation branch (QA-015).
 */
export function resolveDisputePaymentNextStatus(
  currentStatus: string,
  isFunded: boolean,
): "REFUNDED" | "CANCELLED" | null {
  if (currentStatus === "COMPLETED") return null;
  return isFunded ? "REFUNDED" : "CANCELLED";
}
