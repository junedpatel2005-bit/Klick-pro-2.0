export type PaymentSummaryRow = {
  status: string;
  amount: number;
  baseAmount: number;
  commissionAmount: number | null;
  professionalPayoutAmount: number | null;
  adminNetAmount: number | null;
};

export type AdminPaymentSummary = {
  grossVolume: number;
  proDisbursements: number;
  inEscrow: number;
  platformCommission: number;
};

/**
 * Single source of truth for Admin Finance KPI totals.
 * Avoids Prisma `_sum` null-dropping on legacy rows with missing payout amounts
 * and keeps commission strictly zero when disabled (Rule 6).
 */
export function calculateAdminPaymentSummary(
  rows: PaymentSummaryRow[],
  commissionEnabled: boolean,
): AdminPaymentSummary {
  let grossVolume = 0;
  let proDisbursements = 0;
  let inEscrow = 0;
  let platformCommission = 0;

  for (const row of rows) {
    if (row.status === "COMPLETED" || row.status === "FUNDED") {
      grossVolume += row.amount;
      if (commissionEnabled) {
        platformCommission += row.commissionAmount ?? row.adminNetAmount ?? 0;
      }
    }
    if (row.status === "COMPLETED") {
      proDisbursements +=
        row.professionalPayoutAmount ??
        (commissionEnabled
          ? Math.max(0, row.baseAmount - (row.commissionAmount ?? 0))
          : row.baseAmount || row.amount);
    }
    if (row.status === "FUNDED" || row.status === "AWAITING_ADMIN_APPROVAL") {
      inEscrow += row.amount;
    }
  }

  return {
    grossVolume,
    proDisbursements,
    inEscrow,
    platformCommission,
  };
}

export type ProfessionalWalletSummary = {
  totalEarned: number;
  grossTotal: number;
  totalCommission: number;
  thisMonthEarned: number;
};

/**
 * Single source of truth for Professional "Total earned" and "This month" cards,
 * computed strictly from the same WalletTransaction ledger source so
 * `thisMonthEarned` can never drift above `totalEarned` (QA-003).
 */
export function calculateProfessionalWalletSummary(input: {
  totalEarnedRaw: number;
  totalCommissionRaw: number;
  monthEarnedRaw: number;
  monthCommissionRaw: number;
  fallbackPaymentCommission?: number;
}): ProfessionalWalletSummary {
  const rawEarned = Math.max(0, input.totalEarnedRaw);
  const rawCommissionDebits = Math.abs(input.totalCommissionRaw);
  const totalCommission =
    rawCommissionDebits > 0 ? rawCommissionDebits : Math.max(0, input.fallbackPaymentCommission ?? 0);

  const isGrossEarned = rawCommissionDebits > 0;
  const totalEarned = isGrossEarned ? Math.max(0, rawEarned - totalCommission) : rawEarned;
  const grossTotal = isGrossEarned ? rawEarned : totalEarned + totalCommission;

  const rawEarnedMonth = Math.max(0, input.monthEarnedRaw);
  const rawCommissionMonth = Math.abs(input.monthCommissionRaw);
  const computedMonth = Math.max(0, rawEarnedMonth - rawCommissionMonth);
  const thisMonthEarned = Math.min(computedMonth, totalEarned);

  return {
    totalEarned,
    grossTotal,
    totalCommission,
    thisMonthEarned,
  };
}

export type EarningsTransactionLike = {
  milestoneId: number | null;
  type: string;
};

/**
 * Filters out internal `PLATFORM_COMMISSION` rows and suppresses superseded
 * milestone lifecycle rows so a single milestone never displays multiple credits
 * in Payment activity (QA-001).
 */
export function deduplicateEarningsTransactions<T extends EarningsTransactionLike>(
  transactions: T[],
): T[] {
  const terminalMilestoneIds = new Set(
    transactions
      .filter(
        (t) =>
          t.milestoneId !== null &&
          (t.type === "DISPUTE_PAYOUT" ||
            t.type === "WALLET_MILESTONE_RELEASED" ||
            t.type === "WALLET_MILESTONE_COMPLETED"),
      )
      .map((t) => t.milestoneId as number),
  );

  const disputePayoutMilestoneIds = new Set(
    transactions
      .filter((t) => t.milestoneId !== null && t.type === "DISPUTE_PAYOUT")
      .map((t) => t.milestoneId as number),
  );

  return transactions.filter((tx) => {
    if (tx.type === "PLATFORM_COMMISSION") return false;
    if (
      tx.type === "WALLET_MILESTONE_PENDING_APPROVAL" &&
      tx.milestoneId !== null &&
      terminalMilestoneIds.has(tx.milestoneId)
    ) {
      return false;
    }
    if (
      tx.type === "WALLET_MILESTONE_RELEASED" &&
      tx.milestoneId !== null &&
      disputePayoutMilestoneIds.has(tx.milestoneId)
    ) {
      return false;
    }
    return true;
  });
}
