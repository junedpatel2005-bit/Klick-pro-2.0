import { InvoiceDocument, type InvoiceParty } from "./InvoiceDocument";
import { renderReportPdf } from "./render";

export type WalletReceiptParty = InvoiceParty;

function pdfCurrencyText(value: string): string {
  return value.replace(/₹\s*/g, "INR ");
}

/**
 * Renders a branded PDF receipt for a client/user wallet top-up.
 */
export async function buildWalletTopupReceiptPdf(input: {
  receiptNo: string;
  amount: number;
  updatedBalanceLabel: string;
  transactionRef: string;
  paymentMethod?: string;
  issuedAt?: Date;
  user: WalletReceiptParty;
}): Promise<Buffer> {
  const paymentMethod = input.paymentMethod ?? "Razorpay Checkout";
  return renderReportPdf(
    <InvoiceDocument
      documentTitle="Receipt"
      documentSubtitle="Official Wallet Top-Up Receipt"
      fromPartyLabel="Account Holder"
      toPartyLabel="Credited To"
      footerLabel="Klick-Pro · Official payment receipt"
      invoiceNumber={input.receiptNo}
      issuedAt={input.issuedAt ?? new Date()}
      status="Credited"
      description="Klick-Pro Wallet Top-Up"
      lineDescription={`Method: ${paymentMethod} · Updated Balance: ${pdfCurrencyText(input.updatedBalanceLabel)}`}
      from={{ name: "Klick-Pro", tagline: "Trusted local services marketplace" }}
      billedTo={input.user}
      paidTo={{
        name: "Klick-Pro Wallet",
        email: input.user.email,
      }}
      grossAmount={input.amount}
      netAmount={input.amount}
      grossLabel="Top-up amount"
      netLabel="Amount credited"
      currency="INR"
      paymentReference={input.transactionRef}
      note="This payment receipt confirms funds credited to your Klick-Pro wallet. You can use this balance to fund project milestones anytime."
    />,
  );
}

/**
 * Renders a branded PDF receipt for a professional/user wallet withdrawal lifecycle event.
 */
export async function buildWithdrawalReceiptPdf(input: {
  receiptNo: string;
  status: "REQUESTED" | "COMPLETED" | "FAILED";
  amount: number;
  destination: string;
  updatedBalanceLabel: string;
  utr?: string | null;
  failureReason?: string | null;
  issuedAt?: Date;
  user: WalletReceiptParty;
}): Promise<Buffer> {
  const isCompleted = input.status === "COMPLETED";
  const isFailed = input.status === "FAILED";

  const statusBadge = isCompleted ? "Transferred" : isFailed ? "Restored" : "Pending Approval";
  const subtitle = isCompleted
    ? "Official Withdrawal Payout Receipt"
    : isFailed
      ? "Official Withdrawal Reversal Receipt"
      : "Official Withdrawal Request Receipt";
  const netLabel = isCompleted
    ? "Amount transferred"
    : isFailed
      ? "Amount restored"
      : "Requested amount";
  const description = isCompleted
    ? "Klick-Pro Wallet Withdrawal Payout"
    : isFailed
      ? "Klick-Pro Wallet Withdrawal Reversed"
      : "Klick-Pro Wallet Withdrawal Request";
  const lineDescription = isFailed
    ? `Reason: ${input.failureReason?.trim() || "Rejected or reversed during transfer."} · Balance: ${pdfCurrencyText(input.updatedBalanceLabel)}`
    : `Destination: ${pdfCurrencyText(input.destination).replace(/•/g, "*")} · Balance: ${pdfCurrencyText(input.updatedBalanceLabel)}`;
  const note = isCompleted
    ? "This payout receipt confirms your wallet withdrawal has been transferred to your designated bank or UPI destination."
    : isFailed
      ? "Your withdrawal could not be completed and the full amount has been restored to your available wallet balance."
      : "Your withdrawal request has been submitted and reserved from your available balance pending payout processing.";

  return renderReportPdf(
    <InvoiceDocument
      documentTitle="Receipt"
      documentSubtitle={subtitle}
      fromPartyLabel="Account Holder"
      toPartyLabel="Payout Destination"
      footerLabel="Klick-Pro · Official withdrawal receipt"
      invoiceNumber={input.receiptNo}
      issuedAt={input.issuedAt ?? new Date()}
      status={statusBadge}
      description={description}
      lineDescription={lineDescription}
      from={{ name: "Klick-Pro", tagline: "Trusted local services marketplace" }}
      billedTo={input.user}
      paidTo={{
        name: input.destination,
      }}
      grossAmount={input.amount}
      netAmount={input.amount}
      grossLabel="Withdrawal amount"
      netLabel={netLabel}
      currency="INR"
      paymentReference={input.utr?.trim() || input.receiptNo}
      note={note}
    />,
  );
}
