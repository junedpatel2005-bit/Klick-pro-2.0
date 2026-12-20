import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { ensureWallet, creditWalletFromVerifiedProvider } from "@/lib/wallet-ledger";
import { fetchRazorpayOrderPayments, isRazorpayConfigured } from "@/lib/razorpay";
import {
  getMinWithdrawalAmount,
  isAutoWithdrawalEnabled,
  isCommissionEnabled,
  getPlatformCommissionRate,
} from "@/lib/platform-settings";
import { Prisma } from "@generated/prisma/client";
import { encryptAccountNumber, decryptAccountNumber, maskAccountNumber } from "@/lib/encryption";
import { maskDestinationString } from "@/lib/account-formatting";
import { capitalizeWords } from "@/lib/utils";
import { notifyWalletTopupReceipt, notifyWithdrawalReceipt } from "@/lib/marketplace-notifications";
import {
  emitAdminOverviewUpdate,
} from "@/lib/realtime";
import { encryptRouteToken } from "@/lib/secure-link";

async function sessionFrom(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return null;
  try {
    return await verifySession(token);
  } catch {
    return null;
  }
}
export async function GET(request: NextRequest) {
  const session = await sessionFrom(request);
  if (!session) return NextResponse.json({ error: "Sign-in required." }, { status: 401 });
  const wallet = await ensureWallet(session.userId);

  // Resilient Auto-Reconciliation: If user closed their browser or lost network,
  // reconcile any uncompleted recent top-up directly with Razorpay on page load
  if (isRazorpayConfigured()) {
    try {
      const pendingTopUp = await db.walletTransaction.findFirst({
        where: {
          walletId: wallet.id,
          type: "WALLET_TOP_UP",
          status: "PENDING",
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
        orderBy: { createdAt: "desc" },
      });
      if (pendingTopUp?.providerReference) {
        const payments = await fetchRazorpayOrderPayments(pendingTopUp.providerReference);
        const captured = payments.find(
          (p) =>
            p.status === "captured" &&
            p.amount === pendingTopUp.amount * 100 &&
            p.currency === "INR",
        );
        if (captured) {
          const creditedTx = await db.$transaction((tx) =>
            creditWalletFromVerifiedProvider(tx, {
              userId: session.userId,
              amount: pendingTopUp.amount,
              providerReference: pendingTopUp.providerReference!,
              providerPaymentId: captured.id,
            }),
          );
          void notifyWalletTopupReceipt({
            userId: session.userId,
            amount: pendingTopUp.amount,
            transactionId: creditedTx.id,
            paymentId: captured.id,
            orderId: pendingTopUp.providerReference!,
          }).catch(() => undefined);
        }
      }
    } catch (reconcileErr) {
      console.warn("Wallet auto-reconciliation warning:", reconcileErr);
    }
  }
  const commissionEnabled = await isCommissionEnabled();
  const commissionRate = await getPlatformCommissionRate();
  const transactions = await db.walletTransaction.findMany({
    where: {
      walletId: wallet.id,
      ...(commissionEnabled ? {} : { type: { not: "PLATFORM_COMMISSION" } }),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [earned, earnedThisMonth, commissionDebits, commissionDebitsThisMonth, paymentCommission] =
    await Promise.all([
      db.walletTransaction.aggregate({
        where: {
          walletId: wallet.id,
          type: { in: ["MILESTONE_EARNING", "DISPUTE_PAYOUT"] },
          status: "COMPLETED",
        },
        _sum: { amount: true },
      }),
      db.walletTransaction.aggregate({
        where: {
          walletId: wallet.id,
          type: { in: ["MILESTONE_EARNING", "DISPUTE_PAYOUT"] },
          status: "COMPLETED",
          createdAt: { gte: startOfMonth },
        },
        _sum: { amount: true },
      }),
      db.walletTransaction.aggregate({
        where: {
          walletId: wallet.id,
          type: "PLATFORM_COMMISSION",
          status: "COMPLETED",
        },
        _sum: { amount: true },
      }),
      db.walletTransaction.aggregate({
        where: {
          walletId: wallet.id,
          type: "PLATFORM_COMMISSION",
          status: "COMPLETED",
          createdAt: { gte: startOfMonth },
        },
        _sum: { amount: true },
      }),
      db.payment.aggregate({
        where: { professionalId: session.userId, status: "COMPLETED" },
        _sum: { commissionAmount: true },
      }),
    ]);

  const canWithdraw = session.role === "PROFESSIONAL" || session.role === "CLIENT";
  const rawEarned = earned._sum.amount ?? 0;
  const rawCommissionDebits = Math.abs(commissionDebits._sum.amount ?? 0);
  const totalCommission =
    rawCommissionDebits > 0 ? rawCommissionDebits : (paymentCommission?._sum.commissionAmount ?? 0);

  // If commission was debited as a separate wallet transaction, rawEarned is the gross milestone amount
  const isGrossEarned = rawCommissionDebits > 0;
  const totalEarned = isGrossEarned ? Math.max(0, rawEarned - totalCommission) : rawEarned;
  const grossTotal = isGrossEarned ? rawEarned : totalEarned + totalCommission;

  const rawEarnedMonth = earnedThisMonth._sum.amount ?? 0;
  const rawCommissionMonth = Math.abs(commissionDebitsThisMonth._sum.amount ?? 0);
  const thisMonthEarned = Math.max(0, rawEarnedMonth - rawCommissionMonth);

  const withdrawals = canWithdraw ? wallet.pendingBalance : 0;
  const rawWithdrawals = canWithdraw
    ? await db.projectWithdrawal.findMany({
        where: { professionalId: session.userId },
        orderBy: { createdAt: "desc" },
        take: 10,
      })
    : [];
  const withdrawalHistory = rawWithdrawals.map((w) => {
    if (!w.destinationLabel) return w;
    try {
      const parsed = JSON.parse(w.destinationLabel);
      if (parsed && typeof parsed === "object") {
        const maskedParsed = { ...parsed };
        if (maskedParsed.accountNumber) {
          maskedParsed.accountNumber = maskAccountNumber(maskedParsed.last4 || maskedParsed.accountNumber);
        }
        if (maskedParsed.cardNumber) {
          maskedParsed.cardNumber = maskAccountNumber(maskedParsed.last4 || maskedParsed.cardNumber);
        }
        return {
          ...w,
          destinationLabel: JSON.stringify(maskedParsed),
        };
      }
    } catch {
      return {
        ...w,
        destinationLabel: maskDestinationString(w.destinationLabel),
      };
    }
    return {
      ...w,
      destinationLabel: maskDestinationString(w.destinationLabel),
    };
  });
  const available = canWithdraw ? Math.max(0, wallet.balance - withdrawals) : wallet.balance;
  const minWithdrawalAmount = await getMinWithdrawalAmount();

  // Active Locked / Frozen Milestones for Clients during Validity Period
  let lockedMilestones: Array<{
    id: number;
    title: string;
    amount: number;
    validityDays: number;
    releaseAt: Date | null;
    autoReleaseStatus: string;
    createdAt: Date;
    jobTitle: string;
    jobId: number;
    projectId: number;
    professionalName: string;
    hasDispute: boolean;
    disputeId: number | null;
    disputeStatus: string | null;
    disputeIssueType: string | null;
  }> = [];

  let frozenAmount = 0;
  let disputedFrozenAmount = 0;

  if (session.role === "CLIENT") {
    const [rawLocked, activeDisputes] = await Promise.all([
      db.projectMilestone.findMany({
        where: {
          clientId: session.userId,
          validityDays: { gt: 0 },
          autoReleaseStatus: { in: ["PENDING", "PAUSED_DISPUTE"] },
          payment: {
            status: { in: ["FUNDED", "PENDING"] },
          },
        },
        include: {
          tracking: {
            select: {
              id: true,
              job: { select: { id: true, title: true } },
              professional: { select: { id: true, firstName: true, lastName: true } },
            },
          },
          payment: { select: { id: true, amount: true, status: true } },
        },
        orderBy: { releaseAt: "asc" },
      }),
      db.projectDispute.findMany({
        where: {
          clientId: session.userId,
          status: { notIn: ["RESOLVED", "CLOSED"] },
        },
        select: {
          id: true,
          trackingId: true,
          milestoneId: true,
          status: true,
          issueType: true,
          createdAt: true,
        },
      }),
    ]);

    lockedMilestones = rawLocked.map((m) => {
      const profName = `${m.tracking?.professional?.firstName ?? "Professional"} ${m.tracking?.professional?.lastName ?? ""}`.trim();
      const dispute = activeDisputes.find(
        (d) => d.trackingId === m.trackingId && (d.milestoneId === m.id || d.milestoneId === null),
      );
      const isDisputed = Boolean(dispute);

      if (!isDisputed && m.autoReleaseStatus === "PAUSED_DISPUTE") {
        void db.projectMilestone.update({
          where: { id: m.id },
          data: { autoReleaseStatus: "PENDING" },
        }).catch(() => {});
      }

      return {
        id: m.id,
        title: m.title,
        amount: m.amount,
        validityDays: m.validityDays,
        releaseAt: m.releaseAt,
        autoReleaseStatus: isDisputed ? "PAUSED_DISPUTE" : (m.autoReleaseStatus === "PAUSED_DISPUTE" ? "PENDING" : (m.autoReleaseStatus ?? "PENDING")),
        createdAt: m.createdAt,
        jobTitle: m.tracking?.job?.title ?? "Contract Milestone",
        jobId: m.tracking?.job?.id ?? 0,
        jobToken: m.tracking?.job?.id ? encryptRouteToken("job", m.tracking.job.id) : null,
        projectId: m.tracking?.id ?? m.trackingId,
        projectToken: encryptRouteToken("project", m.tracking?.id ?? m.trackingId),
        professionalName: profName,
        hasDispute: isDisputed,
        disputeId: dispute?.id ?? null,
        disputeStatus: dispute?.status ?? null,
        disputeIssueType: dispute?.issueType ?? null,
      };
    });

    frozenAmount = lockedMilestones.reduce((acc, curr) => acc + curr.amount, 0);
    disputedFrozenAmount = lockedMilestones
      .filter((m) => m.hasDispute)
      .reduce((acc, curr) => acc + curr.amount, 0);
  }

  const totalFunds = session.role === "CLIENT" ? wallet.balance + frozenAmount : wallet.balance;

  return NextResponse.json({
    wallet,
    total: totalEarned,
    thisMonth: thisMonthEarned,
    grossTotal: commissionEnabled ? grossTotal : totalEarned,
    commission: commissionEnabled ? totalCommission : 0,
    available,
    reserved: withdrawals + frozenAmount,
    frozenAmount,
    disputedFrozenAmount,
    totalFunds,
    lockedMilestones,
    withdrawals: withdrawalHistory,
    transactions,
    minWithdrawalAmount,
    commissionEnabled,
    commissionRate,
  });
}
import {
  getOrCreateRazorpayXContact,
  createBankFundAccount,
  createUpiFundAccount,
  createRazorpayXPayout,
  isRazorpayXConfigured,
  validateUpiVpa,
  validateIfsc,
  validateAccountNumber,
} from "@/lib/razorpayx";

export async function POST(request: NextRequest) {
  const session = await sessionFrom(request);
  if (!session || (session.role !== "PROFESSIONAL" && session.role !== "CLIENT"))
    return NextResponse.json({ error: "Sign-in required." }, { status: 401 });

  const rawBody = await request.json().catch(() => null);
  const parsed = z
    .object({
      amount: z
        .number({ error: "Enter a valid numeric withdrawal amount." })
        .int("Withdrawal amount must be a whole number in INR.")
        .positive("Withdrawal amount must be greater than zero."),
      destinationType: z.enum(["BANK", "UPI"], {
        error: "Select a valid payout destination type (BANK or UPI).",
      }).default("BANK"),
      destinationLabel: z.string().trim().max(1000).optional().default(""),
      saveDetails: z.boolean().optional().default(false),
      linkedAccountId: z.number().int().positive().optional(),
      accountHolder: z.string().trim().optional(),
      accountNumber: z.string().trim().optional(),
      ifscCode: z.string().trim().optional(),
      bankName: z.string().trim().optional(),
      upiId: z.string().trim().optional(),
      upiHolder: z.string().trim().optional(),
    })
    .safeParse(rawBody);

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error:
          firstIssue?.message ||
          "Enter a valid withdrawal amount and payout destination.",
      },
      { status: 400 },
    );
  }

  const minWithdrawalAmount = await getMinWithdrawalAmount();
  if (parsed.data.amount < minWithdrawalAmount) {
    return NextResponse.json(
      {
        error: `Minimum withdrawal amount is ₹${minWithdrawalAmount.toLocaleString("en-IN")}.`,
      },
      { status: 400 },
    );
  }

  // Parse structured destination details
  let destDetails: {
    type?: string;
    accountHolder?: string;
    accountNumber?: string;
    ifsc?: string;
    bankName?: string;
    upiId?: string;
    upiHolder?: string;
  } = {};

  try {
    destDetails = JSON.parse(parsed.data.destinationLabel);
  } catch {
    // plain string fallback
  }

  const destinationType = parsed.data.destinationType;
  const accountHolder = (parsed.data.accountHolder || destDetails.accountHolder || "").trim();
  let accountNumber = (parsed.data.accountNumber || destDetails.accountNumber || "").trim();
  let ifsc = (parsed.data.ifscCode || destDetails.ifsc || "").trim().toUpperCase();
  const bankName = (parsed.data.bankName || destDetails.bankName || "").trim();
  let upiId = (parsed.data.upiId || destDetails.upiId || "").trim().toLowerCase();
  let upiHolder = (parsed.data.upiHolder || destDetails.upiHolder || accountHolder).trim();

  // Smart fallback: If upiId was not supplied explicitly, extract from raw destinationLabel if it's a VPA
  if (!upiId && destinationType === "UPI") {
    const rawLabel = parsed.data.destinationLabel.trim().toLowerCase();
    if (rawLabel.includes("@") && !rawLabel.includes(" ")) {
      upiId = rawLabel;
    }
  }

  // Smart fallback: Extract bank account & IFSC from legacy format "1234567890 (IFSC: HDFC0001234)"
  if ((!accountNumber || !ifsc) && destinationType === "BANK" && parsed.data.destinationLabel.includes("IFSC:")) {
    const match = parsed.data.destinationLabel.match(/^(\d+)\s*\(IFSC:\s*([A-Z0-9]+)\)$/i);
    if (match) {
      if (!accountNumber && match[1]) accountNumber = match[1];
      if (!ifsc && match[2]) ifsc = match[2].toUpperCase();
    }
  }

  // If bank account is masked or already encrypted from saved details, resolve from user's linked accounts
  if (destinationType === "BANK" && (accountNumber.includes("•") || !accountNumber || accountNumber.startsWith("enc:v1:"))) {
    const trailingDigitsMatch = accountNumber.replace(/\s+/g, "").match(/(\d{4})$/);
    const extractedLast4 = trailingDigitsMatch ? trailingDigitsMatch[1] : undefined;

    const linked = parsed.data.linkedAccountId
      ? await db.userLinkedAccount.findFirst({
          where: {
            id: parsed.data.linkedAccountId,
            userId: session.userId,
            accountType: "BANK",
          },
        })
      : await db.userLinkedAccount.findFirst({
          where: {
            userId: session.userId,
            accountType: "BANK",
            ...(ifsc ? { ifscCode: ifsc } : {}),
            ...(extractedLast4 ? { last4: extractedLast4 } : {}),
          },
          orderBy: { isDefault: "desc" },
        });

    if (linked) {
      const decrypted = linked.accountNumber
        ? decryptAccountNumber(linked.accountNumber, { silent: true })
        : "";
      if (!decrypted) {
        return NextResponse.json(
          {
            error:
              "Your saved bank account details need to be re-verified. Please open Saved Bank & UPI Accounts, edit this account, and re-enter your account number.",
          },
          { status: 400 },
        );
      }
      accountNumber = decrypted;
    }
  }

  const wallet = await ensureWallet(session.userId);
  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      razorpayContactId: true,
    },
  });
  if (!user) {
    return NextResponse.json({ error: "User profile not found." }, { status: 404 });
  }
  const userName = `${user.firstName} ${user.lastName}`.trim();

  // Validate method-specific formats
  if (destinationType === "BANK") {
    const accValidation = validateAccountNumber(accountNumber, bankName, ifsc);
    if (!accValidation.valid) {
      return NextResponse.json(
        { error: accValidation.message ?? "Please enter a valid bank account number." },
        { status: 400 },
      );
    }
    const ifscValidation = validateIfsc(ifsc);
    if (!ifscValidation.valid) {
      return NextResponse.json(
        { error: ifscValidation.message ?? "Please enter a valid 11-character IFSC code." },
        { status: 400 },
      );
    }
    if (!accountHolder || accountHolder.trim().length < 2) {
      return NextResponse.json(
        { error: "Please enter the account holder name as per bank records." },
        { status: 400 },
      );
    }
  } else if (destinationType === "UPI") {
    const vpaValidation = validateUpiVpa(upiId);
    if (!vpaValidation.valid) {
      return NextResponse.json(
        { error: vpaValidation.message ?? "Invalid UPI ID. Please check and try again." },
        { status: 400 },
      );
    }
    if (!upiHolder || upiHolder.trim().length < 2) {
      if (accountHolder && accountHolder.trim().length >= 2) {
        upiHolder = accountHolder.trim();
      } else {
        return NextResponse.json(
          { error: "Please enter your name as registered with your UPI account." },
          { status: 400 },
        );
      }
    }
  }

  // Format structured destination details with AES-256-GCM encryption for bank accounts
  const cleanAccForDest = accountNumber.replace(/\s+/g, "");
  const encAccForDest = destinationType === "BANK" && cleanAccForDest ? encryptAccountNumber(cleanAccForDest) : null;

  const structuredDestination = JSON.stringify(
    destinationType === "BANK"
      ? {
          type: "BANK",
          bankName: bankName ? capitalizeWords(bankName) : "Bank Transfer",
          accountHolder: accountHolder ? capitalizeWords(accountHolder) : "",
          accountNumber: encAccForDest ? encAccForDest.encrypted : "",
          last4: encAccForDest ? encAccForDest.last4 : cleanAccForDest.slice(-4),
          ifsc: ifsc.trim().toUpperCase(),
        }
      : {
          type: "UPI",
          upiId: upiId.trim().toLowerCase(),
          upiHolder: upiHolder ? capitalizeWords(upiHolder) : "",
        },
  );

  const autoWithdrawal = await isAutoWithdrawalEnabled();

  // Always reserve pendingBalance first inside a transaction with status PENDING.
  // Never generate synthetic UTRs or mark COMPLETED without verified real payout evidence.
  let withdrawal: Awaited<ReturnType<typeof db.projectWithdrawal.create>>;
  try {
    withdrawal = await db.$transaction(async (tx) => {
      const reserved = await tx.$executeRaw(
        Prisma.sql`UPDATE wallets
          SET pending_balance = pending_balance + ${parsed.data.amount}
          WHERE id = ${wallet.id}
            AND balance - pending_balance >= ${parsed.data.amount}`,
      );
      if (reserved !== 1) throw new Error("Withdrawal amount exceeds your available balance.");

      const created = await tx.projectWithdrawal.create({
        data: {
          professionalId: session.userId,
          amount: parsed.data.amount,
          destinationType: destinationType,
          destinationLabel: structuredDestination,
          status: "PENDING",
          payoutMode: destinationType === "UPI" ? "UPI" : "IMPS",
        },
      });

      // Optional: Save to linked accounts for future 1-click requests
      if (parsed.data.saveDetails) {
        if (destinationType === "BANK" && accountNumber) {
          const cleanAcc = accountNumber.replace(/\s+/g, "");
          const enc = encryptAccountNumber(cleanAcc);
          const existingAcc = await tx.userLinkedAccount.findFirst({
            where: {
              userId: session.userId,
              accountType: "BANK",
              last4: enc.last4,
            },
          });
          if (existingAcc) {
            await tx.userLinkedAccount.update({
              where: { id: existingAcc.id },
              data: {
                bankName: bankName ? capitalizeWords(bankName) : existingAcc.bankName,
                accountHolder: accountHolder ? capitalizeWords(accountHolder) : existingAcc.accountHolder,
                accountNumber: enc.encrypted,
                ifscCode: ifsc,
              },
            });
          } else {
            await tx.userLinkedAccount.create({
              data: {
                userId: session.userId,
                accountType: "BANK",
                accountHolder: accountHolder ? capitalizeWords(accountHolder) : null,
                accountNumber: enc.encrypted,
                last4: enc.last4,
                ifscCode: ifsc,
                bankName: bankName ? capitalizeWords(bankName) : null,
                isDefault: false,
              },
            });
          }
        } else if (destinationType === "UPI" && upiId) {
          const cleanUpi = upiId.trim().toLowerCase();
          const existingAcc = await tx.userLinkedAccount.findFirst({
            where: { userId: session.userId, upiId: cleanUpi },
          });
          if (existingAcc) {
            await tx.userLinkedAccount.update({
              where: { id: existingAcc.id },
              data: {
                accountHolder: upiHolder ? capitalizeWords(upiHolder) : existingAcc.accountHolder,
              },
            });
          } else {
            const parts = cleanUpi.split("@");
            await tx.userLinkedAccount.create({
              data: {
                userId: session.userId,
                accountType: "UPI",
                accountHolder: upiHolder ? capitalizeWords(upiHolder) : null,
                upiId: cleanUpi,
                last4: parts[0]?.slice(-4) ?? null,
                isDefault: false,
              },
            });
          }
        }
      }

      return created;
    });

    // Only attempt automated payout dispatch when RazorpayX payout rails are configured.
    // Otherwise, keep the withdrawal in PENDING for admin processing.
    if (autoWithdrawal && isRazorpayXConfigured()) {
      try {
        const contactId =
          user.razorpayContactId ||
          (await getOrCreateRazorpayXContact({
            userId: user.id,
            name: userName || `User #${user.id}`,
            email: user.email,
            phone: user.phone,
          }));
        if (!user.razorpayContactId) {
          await db.user.update({
            where: { id: user.id },
            data: { razorpayContactId: contactId },
          });
        }

        const fundAccountId =
          destinationType === "UPI"
            ? await createUpiFundAccount({ contactId, upiId })
            : await createBankFundAccount({
                contactId,
                accountHolder: accountHolder || userName || `User #${user.id}`,
                accountNumber: cleanAccForDest,
                ifsc,
              });

        const payout = await createRazorpayXPayout({
          fundAccountId,
          amountRupees: parsed.data.amount,
          mode: destinationType === "UPI" ? "UPI" : "IMPS",
          referenceId: `wd_${withdrawal.id}`,
          narration: "KlickPro Withdrawal",
        });

        const hasVerifiedEvidence =
          !payout.simulated && payout.status === "processed" && Boolean(payout.utr?.trim());

        if (payout.status !== "failed") {
          withdrawal = await db.$transaction(async (tx) => {
            const nextStatus = hasVerifiedEvidence ? "COMPLETED" : "PROCESSING";
            const claimed = await tx.projectWithdrawal.updateMany({
              where: { id: withdrawal.id, status: "PENDING" },
              data: {
                status: nextStatus,
                providerTransferId: payout.id,
                utr: hasVerifiedEvidence ? payout.utr : null,
                processedAt: hasVerifiedEvidence ? new Date() : null,
              },
            });
            if (claimed.count !== 1) {
              return tx.projectWithdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } });
            }

            const deducted = await tx.wallet.updateMany({
              where: {
                id: wallet.id,
                balance: { gte: parsed.data.amount },
                pendingBalance: { gte: parsed.data.amount },
              },
              data: {
                balance: { decrement: parsed.data.amount },
                pendingBalance: { decrement: parsed.data.amount },
              },
            });
            if (deducted.count !== 1) {
              throw new Error("Wallet reservation could not be consumed.");
            }

            await tx.walletTransaction.create({
              data: {
                walletId: wallet.id,
                amount: -parsed.data.amount,
                type: "WITHDRAWAL",
                status: nextStatus,
                description: hasVerifiedEvidence
                  ? `Withdrawal of ₹${parsed.data.amount.toLocaleString("en-IN")} transferred via ${payout.mode}`
                  : `Withdrawal of ₹${parsed.data.amount.toLocaleString("en-IN")} processing via RazorpayX (${payout.mode})`,
                idempotencyKey: `payout-${withdrawal.id}`,
                providerReference: payout.id,
                metadataJson: JSON.stringify({
                  withdrawalId: withdrawal.id,
                  payoutId: payout.id,
                  utr: payout.utr,
                }),
              },
            });

            return tx.projectWithdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } });
          });
        }
      } catch (autoErr) {
        console.warn("wallet.autoWithdrawal.deferred_to_admin", {
          withdrawalId: withdrawal.id,
          error: autoErr instanceof Error ? autoErr.message : String(autoErr),
        });
      }
    }

    const destinationSummary =
      destinationType === "UPI"
        ? `UPI (${upiId})`
        : `${bankName ? capitalizeWords(bankName) : "Bank"} ••••${cleanAccForDest.slice(-4)}`;

    const isCompletedNow = withdrawal.status === "COMPLETED";
    void notifyWithdrawalReceipt({
      userId: session.userId,
      withdrawalId: withdrawal.id,
      status: isCompletedNow ? "COMPLETED" : "REQUESTED",
      amount: parsed.data.amount,
      destination: destinationSummary,
      utr: withdrawal.utr,
    }).catch(() => undefined);

    if (withdrawal.status === "PENDING") {
      // Notify all active admins that a withdrawal request is pending their approval
      const { notifyRole } = await import("@/lib/marketplace-notifications");
      const senderName = userName || `User #${session.userId}`;
      void notifyRole("ADMIN", {
        type: "WITHDRAWAL_REQUESTED",
        title: "New Withdrawal Request",
        description: `${senderName} requested a withdrawal of ₹${parsed.data.amount.toLocaleString(
          "en-IN",
        )} (${destinationSummary}).`,
        href: "/admin/finance",
      }).catch(() => undefined);
    }
    emitAdminOverviewUpdate();
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Withdrawal amount exceeds your available balance."
    )
      return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }

  const destinationText =
    destinationType === "UPI"
      ? `UPI ID (${upiId})`
      : `Bank Account (${bankName || "Bank"}, ending in ${accountNumber.slice(-4)})`;

  const responseMessage =
    withdrawal.status === "COMPLETED"
      ? `Withdrawal of ₹${parsed.data.amount.toLocaleString(
          "en-IN",
        )} transferred to your ${destinationText}! UTR: ${withdrawal.utr}`
      : withdrawal.status === "PROCESSING"
        ? `Withdrawal of ₹${parsed.data.amount.toLocaleString(
            "en-IN",
          )} to ${destinationText} is processing via bank rails.`
        : `Withdrawal request of ₹${parsed.data.amount.toLocaleString(
            "en-IN",
          )} to ${destinationText} submitted successfully! Your request has been forwarded to Admin for approval in the Finance portal.`;

  return NextResponse.json(
    {
      withdrawal,
      message: responseMessage,
    },
    { status: 201 },
  );
}
