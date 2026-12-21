export type UserDeletionBlockerCounts = {
  activeProjects: number;
  fundedEscrowCount: number;
  fundedEscrowAmount: number;
  openDisputes: number;
  pendingWithdrawals: number;
};

export type UserDeletionBlockers = UserDeletionBlockerCounts & {
  blocked: boolean;
  reasons: string[];
  message: string;
};

export function isProjectActiveForDeletion(status: string): boolean {
  return !["COMPLETED", "CLOSED", "CANCELLED"].includes(status.toUpperCase());
}

/**
 * Pure safety-block check executed before permanently deleting a user account.
 * Prevents wiping running projects, orphaned escrow funds, open disputes,
 * or pending withdrawal requests.
 */
export function evaluateUserDeletionBlockers(
  counts: UserDeletionBlockerCounts,
): UserDeletionBlockers {
  const reasons: string[] = [];

  if (counts.activeProjects > 0) {
    reasons.push(
      `${counts.activeProjects} active project${counts.activeProjects === 1 ? "" : "s"}`,
    );
  }
  if (counts.fundedEscrowCount > 0) {
    reasons.push(
      `₹${counts.fundedEscrowAmount.toLocaleString("en-IN")} held in escrow (${counts.fundedEscrowCount} payment${counts.fundedEscrowCount === 1 ? "" : "s"})`,
    );
  }
  if (counts.openDisputes > 0) {
    reasons.push(`${counts.openDisputes} open dispute${counts.openDisputes === 1 ? "" : "s"}`);
  }
  if (counts.pendingWithdrawals > 0) {
    reasons.push(
      `${counts.pendingWithdrawals} pending withdrawal${counts.pendingWithdrawals === 1 ? "" : "s"}`,
    );
  }

  const blocked = reasons.length > 0;
  const message = blocked
    ? `Cannot permanently delete this user yet because they have ${reasons.join(", ")}. Please deactivate the account to block sign-in, finish or settle these items first, then delete.`
    : "";

  return {
    ...counts,
    blocked,
    reasons,
    message,
  };
}

export class UserDeletionBlockedError extends Error {
  readonly blockers: UserDeletionBlockers;

  constructor(blockers: UserDeletionBlockers) {
    super(blockers.message);
    this.name = "UserDeletionBlockedError";
    this.blockers = blockers;
  }
}
