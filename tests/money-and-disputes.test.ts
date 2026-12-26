import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateAdminPaymentSummary,
  calculateProfessionalWalletSummary,
  deduplicateEarningsTransactions,
} from "../src/lib/money-summary";
import {
  isClientWinsRevisionDecision,
  resolveDisputePaymentNextStatus,
  validateDisputeSettlementState,
} from "../src/lib/dispute-guards";
import {
  PERSON_NAME_REGEX,
  extractTemplatePlaceholders,
  isSafeEmailActionUrl,
  isSafeEvidenceUrl,
  sanitizePersonName,
  stripHtmlTags,
} from "../src/lib/validation-utils";
import { isAnalyticsRouteExcluded, sanitizeAnalyticsPath } from "../src/lib/analytics";
import {
  evaluateUserDeletionBlockers,
  isProjectActiveForDeletion,
} from "../src/lib/user-deletion-guards";

describe("money-summary (QA-001, QA-002, QA-003)", () => {
  it("computes Admin Finance totals accurately when commission is OFF (including legacy nulls)", () => {
    const summary = calculateAdminPaymentSummary(
      [
        {
          status: "COMPLETED",
          amount: 1000,
          baseAmount: 1000,
          commissionAmount: 0,
          professionalPayoutAmount: null, // legacy row must NOT be dropped
          adminNetAmount: 0,
        },
        {
          status: "COMPLETED",
          amount: 500,
          baseAmount: 500,
          commissionAmount: 0,
          professionalPayoutAmount: 500,
          adminNetAmount: 0,
        },
        {
          status: "FUNDED",
          amount: 300,
          baseAmount: 300,
          commissionAmount: 0,
          professionalPayoutAmount: null,
          adminNetAmount: 0,
        },
        {
          status: "CANCELLED",
          amount: 999,
          baseAmount: 999,
          commissionAmount: 0,
          professionalPayoutAmount: 0,
          adminNetAmount: 0,
        },
      ],
      false,
    );

    assert.deepEqual(summary, {
      grossVolume: 1800,
      proDisbursements: 1500,
      inEscrow: 300,
      platformCommission: 0,
    });
  });

  it("computes commission totals accurately when commission is ON", () => {
    const summary = calculateAdminPaymentSummary(
      [
        {
          status: "COMPLETED",
          amount: 100,
          baseAmount: 100,
          commissionAmount: 20,
          professionalPayoutAmount: 80,
          adminNetAmount: 20,
        },
        {
          status: "AWAITING_ADMIN_APPROVAL",
          amount: 50,
          baseAmount: 50,
          commissionAmount: 10,
          professionalPayoutAmount: 40,
          adminNetAmount: 10,
        },
      ],
      true,
    );

    assert.deepEqual(summary, {
      grossVolume: 100,
      proDisbursements: 80,
      inEscrow: 50,
      platformCommission: 20,
    });
  });

  it("keeps Professional 'This month' <= 'Total earned' using the same ledger source", () => {
    const summary = calculateProfessionalWalletSummary({
      totalEarnedRaw: 2000,
      totalCommissionRaw: -400,
      monthEarnedRaw: 2500, // even if a weird query returned > total
      monthCommissionRaw: 0,
    });

    assert.equal(summary.totalEarned, 1600);
    assert.equal(summary.grossTotal, 2000);
    assert.equal(summary.totalCommission, 400);
    assert.equal(summary.thisMonthEarned, 1600);
    assert.ok(summary.thisMonthEarned <= summary.totalEarned);
  });

  it("deduplicates QA-001 triple INV #10 rows down to the single DISPUTE_PAYOUT row", () => {
    const rows = [
      { id: 1, milestoneId: 10, type: "WALLET_MILESTONE_PENDING_APPROVAL" },
      { id: 2, milestoneId: 10, type: "DISPUTE_PAYOUT" },
      { id: 3, milestoneId: 10, type: "WALLET_MILESTONE_RELEASED" },
      { id: 4, milestoneId: 11, type: "WALLET_MILESTONE_PENDING_APPROVAL" },
      { id: 5, milestoneId: 11, type: "WALLET_MILESTONE_RELEASED" },
      { id: 6, milestoneId: 11, type: "PLATFORM_COMMISSION" },
    ];

    const deduped = deduplicateEarningsTransactions(rows);
    assert.deepEqual(
      deduped.map((r) => r.id),
      [2, 5],
    );
  });
});

describe("dispute-guards (QA-015, QA-016)", () => {
  it("blocks CLIENT_WINS refund on an already COMPLETED payment with 409", () => {
    const isRevision = isClientWinsRevisionDecision({
      decision: "CLIENT_WINS",
      clientAction: "REFUND",
      issueType: "QUALITY_OF_WORK",
      refundAmount: 45,
    });
    assert.equal(isRevision, false);

    const check = validateDisputeSettlementState({
      decision: "CLIENT_WINS",
      isRevision,
      paymentStatus: "COMPLETED",
      milestoneAutoReleaseStatus: "RELEASED",
      refundAmount: 45,
      payoutAmount: 0,
      escrowBalance: 0,
    });
    assert.equal(check.ok, false);
    if (!check.ok) assert.equal(check.status, 409);
  });

  it("allows CLIENT_WINS revision even if payment status is COMPLETED", () => {
    const isRevision = isClientWinsRevisionDecision({
      decision: "CLIENT_WINS",
      clientAction: "REVISION",
      issueType: "QUALITY_OF_WORK",
      refundAmount: 0,
    });
    assert.equal(isRevision, true);

    const check = validateDisputeSettlementState({
      decision: "CLIENT_WINS",
      isRevision,
      paymentStatus: "COMPLETED",
      milestoneAutoReleaseStatus: "RELEASED",
      refundAmount: 0,
      payoutAmount: 0,
      escrowBalance: 0,
    });
    assert.equal(check.ok, true);
  });

  it("rejects PARTIAL_SETTLEMENT with zero total, exceeding escrow, or released payment", () => {
    assert.equal(
      validateDisputeSettlementState({
        decision: "PARTIAL_SETTLEMENT",
        isRevision: false,
        paymentStatus: "FUNDED",
        refundAmount: 0,
        payoutAmount: 0,
        escrowBalance: 250,
      }).ok,
      false,
    );

    assert.equal(
      validateDisputeSettlementState({
        decision: "PARTIAL_SETTLEMENT",
        isRevision: false,
        paymentStatus: "FUNDED",
        refundAmount: 200,
        payoutAmount: 100,
        escrowBalance: 250,
      }).ok,
      false,
    );

    const releasedCheck = validateDisputeSettlementState({
      decision: "PARTIAL_SETTLEMENT",
      isRevision: false,
      paymentStatus: "COMPLETED",
      milestoneAutoReleaseStatus: "RELEASED",
      refundAmount: 100,
      payoutAmount: 150,
      escrowBalance: 0,
    });
    assert.equal(releasedCheck.ok, false);
    if (!releasedCheck.ok) assert.equal(releasedCheck.status, 409);

    assert.equal(
      validateDisputeSettlementState({
        decision: "PARTIAL_SETTLEMENT",
        isRevision: false,
        paymentStatus: "FUNDED",
        refundAmount: 100,
        payoutAmount: 150,
        escrowBalance: 250,
      }).ok,
      true,
    );
  });

  it("never downgrades a COMPLETED payment to CANCELLED or REFUNDED", () => {
    assert.equal(resolveDisputePaymentNextStatus("COMPLETED", false), null);
    assert.equal(resolveDisputePaymentNextStatus("COMPLETED", true), null);
    assert.equal(resolveDisputePaymentNextStatus("FUNDED", true), "REFUNDED");
    assert.equal(resolveDisputePaymentNextStatus("PENDING", false), "CANCELLED");
  });
});

describe("validation-utils & analytics (QA-004, QA-005, QA-018, QA-020, QA-021, QA-028)", () => {
  it("validates and sanitizes person names", () => {
    assert.equal(PERSON_NAME_REGEX.test("Rushi Shah"), true);
    assert.equal(PERSON_NAME_REGEX.test("O'Connor-Patel"), true);
    assert.equal(PERSON_NAME_REGEX.test("<script>x</script>"), false);
    assert.equal(sanitizePersonName("Aarav<script>x</script> Sharma"), "Aarav Sharma");
  });

  it("strips HTML tags cleanly from plain text fields", () => {
    assert.equal(stripHtmlTags("<b>bold</b> <i>italic</i> <script>alert(1)</script>"), "bold italic");
  });

  it("validates email template action URLs and extracts placeholders", () => {
    assert.equal(isSafeEmailActionUrl("https://klick-pro.com/dashboard"), true);
    assert.equal(isSafeEmailActionUrl("/dashboard"), true);
    assert.equal(isSafeEmailActionUrl("{{action_url}}"), true);
    assert.equal(isSafeEmailActionUrl("javascript:alert(1)"), false);
    assert.equal(isSafeEmailActionUrl("//evil.example.com"), false);
    assert.deepEqual(
      extractTemplatePlaceholders("Hi {{user_name}}, open {{ action_url }} or {{user_name}}"),
      ["user_name", "action_url"],
    );
  });

  it("restricts dispute evidence URLs strictly to app-issued project files", () => {
    assert.equal(isSafeEvidenceUrl("/api/v1/portal/project-files/abc_123-XYZ"), true);
    assert.equal(isSafeEvidenceUrl("/api/portal/project-files/42"), true);
    assert.equal(isSafeEvidenceUrl("https://evil.example.com/x.png"), false);
    assert.equal(isSafeEvidenceUrl("javascript:alert(1)"), false);
    assert.equal(
      isSafeEvidenceUrl(
        "https://klick-pro.com/api/v1/portal/project-files/abc_123",
        "https://klick-pro.com",
      ),
      true,
    );
  });

  it("excludes private portal & auth routes from GA and strips sensitive query params", () => {
    assert.equal(isAnalyticsRouteExcluded("/"), false);
    assert.equal(isAnalyticsRouteExcluded("/pricing"), false);
    assert.equal(isAnalyticsRouteExcluded("/admin/finance"), true);
    assert.equal(isAnalyticsRouteExcluded("/earnings"), true);
    assert.equal(isAnalyticsRouteExcluded("/verification"), true);
    assert.equal(isAnalyticsRouteExcluded("/project/secret-token/tracking"), true);
    assert.equal(isAnalyticsRouteExcluded("/reset-password"), true);

    assert.equal(
      sanitizeAnalyticsPath("/verify", "email=a@b.com&token=secret&utm_source=google"),
      "/verify?utm_source=google",
    );
  });
});

describe("user-deletion-guards (safety block)", () => {
  it("allows deletion when no active projects, escrow, disputes, or withdrawals exist", () => {
    assert.equal(isProjectActiveForDeletion("COMPLETED"), false);
    assert.equal(isProjectActiveForDeletion("CLOSED"), false);
    assert.equal(isProjectActiveForDeletion("CANCELLED"), false);
    assert.equal(isProjectActiveForDeletion("IN_PROGRESS"), true);
    assert.equal(isProjectActiveForDeletion("READY_TO_START"), true);

    const result = evaluateUserDeletionBlockers({
      activeProjects: 0,
      fundedEscrowCount: 0,
      fundedEscrowAmount: 0,
      openDisputes: 0,
      pendingWithdrawals: 0,
    });
    assert.equal(result.blocked, false);
    assert.deepEqual(result.reasons, []);
    assert.equal(result.message, "");
  });

  it("blocks deletion and lists exact reasons for active projects, escrow, disputes, and withdrawals", () => {
    const result = evaluateUserDeletionBlockers({
      activeProjects: 1,
      fundedEscrowCount: 2,
      fundedEscrowAmount: 5000,
      openDisputes: 1,
      pendingWithdrawals: 3,
    });
    assert.equal(result.blocked, true);
    assert.equal(result.reasons.length, 4);
    assert.match(result.message, /1 active project/);
    assert.match(result.message, /₹5,000 held in escrow \(2 payments\)/);
    assert.match(result.message, /1 open dispute/);
    assert.match(result.message, /3 pending withdrawals/);
    assert.match(result.message, /deactivate/i);
  });

  it("blocks deletion when client or professional has wallet balance or pending balance", () => {
    const result = evaluateUserDeletionBlockers({
      activeProjects: 0,
      fundedEscrowCount: 0,
      fundedEscrowAmount: 0,
      openDisputes: 0,
      pendingWithdrawals: 0,
      walletBalance: 500,
      pendingBalance: 250,
    });
    assert.equal(result.blocked, true);
    assert.equal(result.reasons.length, 2);
    assert.match(result.message, /₹500 in wallet balance/);
    assert.match(result.message, /₹250 in pending wallet balance/);
  });
});
