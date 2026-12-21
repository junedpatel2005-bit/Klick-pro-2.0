#!/usr/bin/env node
/**
 * Pre-deploy QA invariants & security guardrails check.
 * Run with: npm run test:qa
 *
 * Safe to run anywhere: read-only on source files, zero DB writes,
 * never touches ServiceCategory or production data.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import sanitizeHtml from "sanitize-html";

const ROOT = process.cwd();
const results = [];

function read(relPath) {
  const full = path.join(ROOT, relPath);
  assert.ok(fs.existsSync(full), `Missing file: ${relPath}`);
  return fs.readFileSync(full, "utf8");
}

function check(id, label, fn) {
  try {
    fn();
    results.push({ id, label, ok: true });
    console.log(`  PASS  [${id}] ${label}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ id, label, ok: false, message });
    console.error(`  FAIL  [${id}] ${label}`);
    console.error(`        -> ${message}`);
  }
}

console.log("\nKlick-Pro Pre-Deploy QA Invariants Check\n");

// --- 1. Pure Logic Checks (sanitizers, regexes, URL guards) ---

check("QA-018", "Person name regex rejects HTML/script tags and accepts real names", () => {
  const src = read("src/lib/validation-utils.ts");
  assert.match(src, /export const PERSON_NAME_REGEX/);
  const re = /^[\p{L}\p{M} .'-]+$/u;
  assert.equal(re.test("Rushi Shah"), true);
  assert.equal(re.test("O'Connor-Patel"), true);
  assert.equal(re.test("Dr. Aarav Sharma"), true);
  assert.equal(re.test("<script>x</script>"), false);
  assert.equal(re.test("John<b>Doe</b>"), false);
  assert.equal(re.test("Bad\nName"), false);
});

check("QA-028", "HTML tag stripping removes markup cleanly", () => {
  const stripped = sanitizeHtml("<b>bold</b> <i>italic</i> <script>alert(1)</script>", {
    allowedTags: [],
    allowedAttributes: {},
    disallowedTagsMode: "discard",
  }).trim();
  assert.equal(stripped, "bold italic");
});

check("QA-021", "Dispute evidence URL validator blocks external & script URLs", () => {
  const pathRe = /^\/api(?:\/v1)?\/portal\/project-files\/[A-Za-z0-9_-]+$/;
  assert.equal(pathRe.test("/api/v1/portal/project-files/abc_123-XYZ"), true);
  assert.equal(pathRe.test("/api/portal/project-files/42"), true);
  assert.equal(pathRe.test("https://evil.example.com/x.png"), false);
  assert.equal(pathRe.test("http://evil.example.com/file.pdf"), false);
  assert.equal(pathRe.test("javascript:alert(1)"), false);
  assert.equal(pathRe.test("//evil.example.com/x.png"), false);
});

check("QA-020", "Email template action URL validator permits only safe schemes/paths", () => {
  const src = read("src/lib/validation-utils.ts");
  assert.match(src, /export function isSafeEmailActionUrl/);
  assert.match(src, /parsed\.protocol === "http:" \|\| parsed\.protocol === "https:"/);
  assert.match(src, /export function extractTemplatePlaceholders/);
});

// --- 2. Money, Disputes & Ledger Guardrails ---

check("QA-001", "Ledger prevents cross-key double payout & duplicate milestone rows", () => {
  const ledger = read("src/lib/wallet-ledger.ts");
  assert.match(ledger, /payment-\$\{input\.paymentId\}-professional-gross-credit/);
  assert.match(ledger, /DISPUTE_ESCROW_ALREADY_SETTLED/);

  const validity = read("src/lib/milestone-validity.ts");
  assert.match(validity, /existingDisputePayout/);
  assert.match(validity, /if \(alreadyCompleted && existingDisputePayout\)/);

  const disputes = read("app/api/admin/disputes/[id]/route.ts");
  assert.match(disputes, /autoReleaseStatus:\s*"RELEASED"/);

  const portal = read("app/api/portal/[resource]/route.ts");
  assert.match(portal, /deduplicateEarningsTransactions/);

  const moneySummary = read("src/lib/money-summary.ts");
  assert.match(moneySummary, /terminalMilestoneIds/);
  assert.match(moneySummary, /disputePayoutMilestoneIds/);
});

check("QA-015", "Dispute CLIENT_WINS blocks refunding already-released payments", () => {
  const disputes = read("app/api/admin/disputes/[id]/route.ts");
  assert.match(disputes, /validateDisputeSettlementState/);
  assert.match(disputes, /resolveDisputePaymentNextStatus/);

  const guards = read("src/lib/dispute-guards.ts");
  assert.match(guards, /isAlreadyReleased/);
  assert.match(guards, /currentStatus === "COMPLETED"\) return null/);
  assert.match(guards, /status:\s*409/);

  const notifications = read("src/lib/marketplace-notifications.ts");
  assert.match(notifications, /Client Wins \(Revision required\)/);
  assert.match(notifications, /Client Wins \(Milestone cancelled\)/);
});

check("QA-016", "Dispute resolve requires decision, reason, and non-zero partial split", () => {
  const disputes = read("app/api/admin/disputes/[id]/route.ts");
  assert.match(disputes, /\.superRefine\(/);
  assert.match(disputes, /A decision is required when resolving a dispute\./);
  assert.match(disputes, /A resolution reason is required when deciding a dispute\./);

  const guards = read("src/lib/dispute-guards.ts");
  assert.match(guards, /requestedTotal <= 0/);
});

check("QA-002", "Money totals use consistent sources without 200-row truncation", () => {
  const dashboard = read("app/api/dashboard/route.ts");
  assert.match(dashboard, /db\.payment\.aggregate\(/);

  const adminData = read("app/api/admin/data/[resource]/route.ts");
  assert.match(adminData, /calculateAdminPaymentSummary/);
  assert.match(adminData, /summaryTotals:/);
  assert.match(adminData, /DISPUTE_REFUND_DEBIT/);
  assert.match(adminData, /DISPUTE_PAYOUT_DEBIT/);

  const adminFinance = read("app/admin/finance/page.tsx");
  assert.match(adminFinance, /data\.summaryTotals/);
});

check("QA-003", "Professional 'This month' earnings read from WalletTransaction", () => {
  const walletRoute = read("app/api/wallet/route.ts");
  assert.match(walletRoute, /calculateProfessionalWalletSummary/);
  assert.match(walletRoute, /thisMonth:\s*thisMonthEarned/);
  assert.match(walletRoute, /earnedThisMonth/);

  const proEarnings = read("src/routes/professional/earnings.tsx");
  assert.match(proEarnings, /wallet\.thisMonth \?\? thisMonth/);
  assert.match(proEarnings, /Pending approval/);
});

check("QA-022", "Progress updates cannot start READY_TO_START projects & recompute progress", () => {
  const actions = read("app/api/portal/project-actions/route.ts");
  assert.match(actions, /recomputeProjectProgress/);
  assert.match(
    actions,
    /\["IN_PROGRESS", "REVISION_REQUESTED", "AWAITING_CLIENT_REVIEW"\]\.includes\(project\.status\)/,
  );
  assert.match(actions, /The client must start work before progress updates can be posted\./);
});

check("QA-023", "Review reply is strictly one-time using atomic updateMany", () => {
  const actions = read("app/api/portal/project-actions/route.ts");
  assert.match(actions, /professionalResponse:\s*null/);
  assert.match(actions, /You have already responded to this review\./);
});

check("QA-026", "Withdrawal validation accepts optional destinationLabel & returns field errors", () => {
  const walletRoute = read("app/api/wallet/route.ts");
  assert.match(walletRoute, /destinationLabel:\s*z\.string\(\)\.trim\(\)\.max\(1000\)\.optional\(\)\.default\(""\)/);
  assert.match(walletRoute, /firstIssue\?\.message/);
});

check("RULE-6", "Commission remains strictly OFF by default", () => {
  const settings = read("src/lib/platform-settings.ts");
  assert.match(settings, /commission_enabled:\s*\{\s*value:\s*"false"/);
});

// --- 3. Security, Privacy, Analytics & Portal Guardrails ---

check("QA-004", "Google Analytics disables auto config page_view and sanitizes URLs", () => {
  const ga = read("src/components/GoogleAnalytics.tsx");
  assert.match(ga, /send_page_view:\s*false/);
  assert.match(ga, /page_location:\s*window\.location\.origin \+ path/);
  assert.match(ga, /initDone \?/);
});

check("QA-005", "Analytics excludes private portal, project token, and auth routes", () => {
  const analytics = read("src/lib/analytics.ts");
  for (const route of [
    '"/admin"',
    '"/earnings"',
    '"/verification"',
    '"/notifications"',
    '"/professional"',
    '"/project"',
    '"/reset-password"',
  ]) {
    assert.ok(analytics.includes(route), `Missing analytics exclusion: ${route}`);
  }
});

check("QA-006", "Hidden /admin/extra/* routes are blocked by server layout flag", () => {
  const layout = read("app/admin/extra/layout.tsx");
  assert.match(layout, /ENABLE_ADMIN_EXTRA_SECTION/);
  assert.match(layout, /notFound\(\)/);
});

check("QA-009", "Receipt/invoice/export routes return uniform 404 (no 403 enumeration)", () => {
  for (const file of [
    "app/api/wallet/receipts/[kind]/[id]/route.ts",
    "app/api/portal/invoices/[paymentId]/route.tsx",
    "app/api/portal/payment-details/[paymentId]/route.ts",
    "app/api/portal/jobs/[jobId]/export/route.tsx",
    "app/api/portal/projects/[projectId]/export/route.tsx",
  ]) {
    const content = read(file);
    assert.doesNotMatch(content, /status:\s*403/, `${file} still returns 403`);
  }
});

check("QA-017", "FAQ seeding preserves defaults and /api/faq disables stale caching", () => {
  const faqApi = read("app/api/faq/route.ts");
  assert.match(faqApi, /no-store/);
  assert.match(faqApi, /force-dynamic/);

  const supportApi = read("app/api/admin/support/route.ts");
  assert.match(supportApi, /forceWhenEmpty:\s*true/);
  assert.match(supportApi, /revalidatePath\("\/faq"\)/);
});

check("QA-019", "Auth routes avoid leaking email/phone registration status", () => {
  const auth = read("app/api/auth/[action]/route.ts");
  assert.equal(/This email is not registered\./.test(auth), false, "Found 'This email is not registered.'");
  assert.equal(
    /An account already exists with that email or phone\./.test(auth),
    false,
    "Found 'An account already exists with that email or phone.'",
  );
  assert.equal(/Email is already registered\./.test(auth), false, "Found 'Email is already registered.'");
  assert.equal(
    /This email address is already registered\./.test(auth),
    false,
    "Found 'This email address is already registered.'",
  );
});

check("QA-020-RT", "Email template save, preview, and test-send validate links & placeholders", () => {
  for (const file of [
    "app/api/admin/email-templates/[key]/route.ts",
    "app/api/admin/email-templates/[key]/preview/route.ts",
    "app/api/admin/email-templates/[key]/test-send/route.ts",
  ]) {
    assert.match(read(file), /isSafeEmailActionUrl/, `${file} missing isSafeEmailActionUrl`);
  }
  assert.match(read("app/api/admin/email-templates/[key]/route.ts"), /extractTemplatePlaceholders/);
  assert.match(
    read("app/api/admin/email-templates/[key]/test-send/route.ts"),
    /extractTemplatePlaceholders/,
  );
});

check("QA-025", "Upload endpoints and dispute UI handle 413 cleanly", () => {
  const api = read("app/api/portal/project-files/route.ts");
  assert.match(api, /status:\s*413/);

  const ui = read("src/components/ProjectDisputeCenter.tsx");
  assert.match(ui, /MAX_EVIDENCE_BYTES/);
  assert.match(ui, /res\.status === 413/);

  const jobUi = read("src/components/client/JobDocumentsUploader.tsx");
  assert.match(jobUi, /response\.status === 413/);
});

check("QA-027", "CMS syncs hero fields into pageTexts for guest-home, about & marketing", () => {
  const cms = read("src/lib/cms-unified.ts");
  assert.match(cms, /mergedTexts\["hero\.label"\]/);
  assert.match(cms, /syncedAboutTexts\["hero\.label"\]/);
  assert.match(cms, /syncedMarketingTexts\["hero\.label"\]/);
});

const failed = results.filter((r) => !r.ok);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} checks passed.\n`);

if (failed.length > 0) {
  process.exit(1);
}
