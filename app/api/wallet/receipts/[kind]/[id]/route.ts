import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { pdfResponse } from "@/lib/reports/pdf/render";
import {
  buildWalletTopupReceiptPdf,
  buildWithdrawalReceiptPdf,
} from "@/lib/reports/pdf/wallet-receipt-pdf";
import { formatWithdrawalDestinationLabel } from "@/lib/marketplace-notifications";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ kind: string; id: string }> },
) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) {
    return NextResponse.json({ error: "Sign-in required." }, { status: 401 });
  }

  let session: Awaited<ReturnType<typeof verifySession>>;
  try {
    session = await verifySession(token);
  } catch {
    return NextResponse.json({ error: "Sign-in required." }, { status: 401 });
  }

  const { kind, id: rawId } = await params;
  const recordId = Number(rawId);
  if (!Number.isInteger(recordId) || recordId < 1) {
    return NextResponse.json({ error: "Invalid receipt ID." }, { status: 400 });
  }

  if (kind === "topup") {
    const tx = await db.walletTransaction.findUnique({
      where: { id: recordId },
      include: {
        wallet: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                address: true,
              },
            },
          },
        },
      },
    });

    if (!tx || tx.type !== "WALLET_TOP_UP" || tx.status !== "COMPLETED") {
      return NextResponse.json({ error: "Completed wallet top-up not found." }, { status: 404 });
    }

    if (session.role !== "ADMIN" && tx.wallet.userId !== session.userId) {
      return NextResponse.json({ error: "Access denied." }, { status: 403 });
    }

    const user = tx.wallet.user;
    const receiptNo = `RCP-WT-${tx.id}`;
    const fullName =
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || "Klick-Pro User";

    const buffer = await buildWalletTopupReceiptPdf({
      receiptNo,
      amount: tx.amount,
      updatedBalanceLabel: `INR ${tx.wallet.balance.toLocaleString("en-IN")}`,
      transactionRef: tx.providerReference || receiptNo,
      issuedAt: tx.createdAt,
      user: {
        name: fullName,
        email: user.email,
        phone: user.phone,
        address: user.address,
      },
    });

    return pdfResponse(buffer, `${receiptNo}.pdf`);
  }

  if (kind === "withdrawal") {
    const withdrawal = await db.projectWithdrawal.findUnique({
      where: { id: recordId },
      include: {
        professional: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            address: true,
          },
        },
      },
    });

    if (!withdrawal) {
      return NextResponse.json({ error: "Withdrawal record not found." }, { status: 404 });
    }

    if (session.role !== "ADMIN" && withdrawal.professionalId !== session.userId) {
      return NextResponse.json({ error: "Access denied." }, { status: 403 });
    }

    const wallet = await db.wallet
      .findUnique({
        where: { userId: withdrawal.professionalId },
        select: { balance: true, pendingBalance: true },
      })
      .catch(() => null);
    const availableBalance = wallet ? Math.max(0, wallet.balance - wallet.pendingBalance) : 0;

    const receiptNo = `WD-${withdrawal.id}`;
    const user = withdrawal.professional;
    const fullName =
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || "Klick-Pro User";
    const status =
      withdrawal.status === "COMPLETED"
        ? "COMPLETED"
        : withdrawal.status === "FAILED"
          ? "FAILED"
          : "REQUESTED";

    const buffer = await buildWithdrawalReceiptPdf({
      receiptNo,
      status,
      amount: withdrawal.amount,
      destination: formatWithdrawalDestinationLabel(
        withdrawal.destinationType,
        withdrawal.destinationLabel,
      ),
      updatedBalanceLabel: `INR ${availableBalance.toLocaleString("en-IN")}`,
      utr: withdrawal.utr,
      failureReason: withdrawal.failureReason,
      issuedAt: withdrawal.processedAt ?? withdrawal.createdAt,
      user: {
        name: fullName,
        email: user.email,
        phone: user.phone,
        address: user.address,
      },
    });

    return pdfResponse(buffer, `${receiptNo}.pdf`);
  }

  return NextResponse.json({ error: "Unsupported receipt type." }, { status: 400 });
}
