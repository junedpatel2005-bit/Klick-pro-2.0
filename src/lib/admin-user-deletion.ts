import "server-only";
import { db } from "@/lib/db";
import { removeProjectFile } from "@/lib/project-file-storage";
import {
  UserDeletionBlockedError,
  evaluateUserDeletionBlockers,
  isProjectActiveForDeletion,
  type UserDeletionBlockers,
} from "@/lib/user-deletion-guards";

export { UserDeletionBlockedError, type UserDeletionBlockers };

export type UserDeletionPreview = {
  user: {
    id: number;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    role: string;
    isActive: boolean;
    isVerified: boolean;
    createdAt: string;
    location: string | null;
  };
  counts: {
    jobsPosted: number;
    jobAttachments: number;
    proposalsAndRequests: number;
    projectsTotal: number;
    activeProjects: number;
    milestones: number;
    workUploads: number;
    payments: number;
    invoices: number;
    withdrawals: number;
    walletTransactions: number;
    linkedAccounts: number;
    disputes: number;
    reviews: number;
    conversations: number;
    messages: number;
    notifications: number;
    verificationRecords: number;
    servicesListed: number;
    savedItems: number;
    storedFiles: number;
    sessions: number;
    openDisputes: number;
    pendingWithdrawals: number;
    fundedEscrowPayments: number;
  };
  financials: {
    walletBalance: number;
    pendingBalance: number;
    completedPaymentsTotal: number;
  };
  highlights: {
    jobTitles: string[];
    projectTitles: string[];
  };
  deletionBlockers: UserDeletionBlockers;
};

async function collectUserDeletionScope(userId: number) {
  const [
    targetUser,
    ownedJobs,
    userRequests,
    userTrackings,
    userWallet,
    messageConvs,
    socketConvs,
    ownedStoredFiles,
  ] = await Promise.all([
    db.user.findFirst({
      where: { id: userId, deleteUser: 0 },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        isVerified: true,
        createdAt: true,
        address: true,
        professionalCity: true,
        avatarUrl: true,
      },
    }),
    db.clientJob.findMany({
      where: { userId },
      select: { id: true, title: true },
      orderBy: { createdAt: "desc" },
    }),
    db.projectRequest.findMany({
      where: { OR: [{ clientId: userId }, { professionalId: userId }] },
      select: { id: true, jobId: true },
    }),
    db.projectTracking.findMany({
      where: { OR: [{ clientId: userId }, { professionalId: userId }] },
      select: {
        id: true,
        jobId: true,
        requestId: true,
        status: true,
        job: { select: { title: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.wallet.findUnique({
      where: { userId },
      select: { id: true, balance: true, pendingBalance: true },
    }),
    db.messageConversation.findMany({
      where: { OR: [{ clientId: userId }, { professionalId: userId }] },
      select: { id: true },
    }),
    db.socketConversation.findMany({
      where: { OR: [{ userAId: userId }, { userBId: userId }] },
      select: { id: true },
    }),
    db.storedFile.findMany({
      where: { ownerId: userId },
      select: { id: true, storageKey: true },
    }),
  ]);

  if (!targetUser) return null;

  const jobIds = ownedJobs.map((j) => j.id);

  // Include any requests or trackings linked to jobs owned by the deleted client
  const [extraRequestsForOwnedJobs, extraTrackingsForOwnedJobs] =
    jobIds.length > 0
      ? await Promise.all([
          db.projectRequest.findMany({
            where: { jobId: { in: jobIds } },
            select: { id: true, jobId: true },
          }),
          db.projectTracking.findMany({
            where: { jobId: { in: jobIds } },
            select: {
              id: true,
              jobId: true,
              requestId: true,
              status: true,
              job: { select: { title: true } },
            },
          }),
        ])
      : [[], []];

  const trackingMap = new Map(
    [...userTrackings, ...extraTrackingsForOwnedJobs].map((t) => [t.id, t]),
  );
  const trackingIds = [...trackingMap.keys()];
  const requestIds = [
    ...new Set([
      ...userRequests.map((r) => r.id),
      ...extraRequestsForOwnedJobs.map((r) => r.id),
      ...[...trackingMap.values()].map((t) => t.requestId),
    ]),
  ];

  const [relatedPayments, relatedDisputes, jobAttachmentFiles] = await Promise.all([
    db.payment.findMany({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(jobIds.length > 0 ? [{ jobId: { in: jobIds } }] : []),
          ...(trackingIds.length > 0 ? [{ projectTrackingId: { in: trackingIds } }] : []),
        ],
      },
      select: { id: true, amount: true, status: true },
    }),
    db.projectDispute.findMany({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          { reporterId: userId },
          { decidedBy: userId },
          ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
        ],
      },
      select: { id: true },
    }),
    jobIds.length > 0
      ? db.clientJobAttachment.findMany({
          where: { jobId: { in: jobIds }, storedFileId: { not: null } },
          include: { storedFile: { select: { id: true, storageKey: true } } },
        })
      : Promise.resolve([]),
  ]);

  const paymentIds = relatedPayments.map((p) => p.id);
  const disputeIds = relatedDisputes.map((d) => d.id);
  const conversationIds = messageConvs.map((c) => c.id);
  const socketConversationIds = socketConvs.map((c) => c.id);

  const storedFileMap = new Map<number, string>();
  for (const f of ownedStoredFiles) {
    storedFileMap.set(f.id, f.storageKey);
  }
  for (const att of jobAttachmentFiles) {
    if (att.storedFile) {
      storedFileMap.set(att.storedFile.id, att.storedFile.storageKey);
    }
  }

  return {
    targetUser,
    ownedJobs,
    jobIds,
    requestIds,
    trackings: [...trackingMap.values()],
    trackingIds,
    userWallet,
    relatedPayments,
    paymentIds,
    disputeIds,
    conversationIds,
    socketConversationIds,
    storedFileIds: [...storedFileMap.keys()],
    storageKeys: [...storedFileMap.values()],
  };
}

export async function getUserDeletionPreview(userId: number): Promise<UserDeletionPreview | null> {
  const scope = await collectUserDeletionScope(userId);
  if (!scope) return null;

  const {
    targetUser,
    ownedJobs,
    jobIds,
    requestIds,
    trackings,
    trackingIds,
    userWallet,
    relatedPayments,
    paymentIds,
    disputeIds,
    conversationIds,
    socketConversationIds,
    storedFileIds,
  } = scope;

  const [
    jobAttachments,
    milestones,
    workUploads,
    invoices,
    withdrawals,
    walletTransactions,
    linkedAccounts,
    reviews,
    msgCount,
    socketMsgCount,
    notifications,
    docReviews,
    personaCount,
    proVerifCount,
    servicesListed,
    favJobs,
    savedPros,
    sessions,
    openDisputes,
    pendingWithdrawals,
  ] = await Promise.all([
    jobIds.length > 0 ? db.clientJobAttachment.count({ where: { jobId: { in: jobIds } } }) : 0,
    db.projectMilestone.count({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
        ],
      },
    }),
    trackingIds.length > 0
      ? db.projectWorkUpload.count({ where: { trackingId: { in: trackingIds } } })
      : 0,
    db.invoice.count({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(paymentIds.length > 0 ? [{ paymentId: { in: paymentIds } }] : []),
        ],
      },
    }),
    db.projectWithdrawal.count({
      where: {
        OR: [
          { professionalId: userId },
          ...(paymentIds.length > 0 ? [{ paymentId: { in: paymentIds } }] : []),
        ],
      },
    }),
    db.walletTransaction.count({
      where: {
        OR: [
          ...(userWallet ? [{ walletId: userWallet.id }] : []),
          ...(paymentIds.length > 0 ? [{ paymentId: { in: paymentIds } }] : []),
        ],
      },
    }),
    db.userLinkedAccount.count({ where: { userId } }),
    db.projectReview.count({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
        ],
      },
    }),
    db.message.count({
      where: {
        OR: [
          { senderId: userId },
          ...(conversationIds.length > 0 ? [{ conversationId: { in: conversationIds } }] : []),
        ],
      },
    }),
    db.socketMessage.count({
      where: {
        OR: [
          { senderId: userId },
          { receiverId: userId },
          ...(socketConversationIds.length > 0
            ? [{ conversationId: { in: socketConversationIds } }]
            : []),
        ],
      },
    }),
    db.userNotification.count({ where: { userId } }),
    db.verificationDocumentReview.count({ where: { userId } }),
    db.personaVerification.count({ where: { userId } }),
    db.professionalVerification.count({ where: { userId } }),
    db.service.count({ where: { professionalId: userId } }),
    db.favoriteJob.count({
      where: {
        OR: [{ userId }, ...(jobIds.length > 0 ? [{ jobId: { in: jobIds } }] : [])],
      },
    }),
    db.savedProfessional.count({
      where: { OR: [{ userId }, { professionalId: userId }] },
    }),
    db.session.count({ where: { userId } }),
    disputeIds.length > 0
      ? db.projectDispute.count({
          where: { id: { in: disputeIds }, status: { not: "RESOLVED" } },
        })
      : 0,
    db.projectWithdrawal.count({
      where: {
        status: "PENDING",
        OR: [
          { professionalId: userId },
          ...(paymentIds.length > 0 ? [{ paymentId: { in: paymentIds } }] : []),
        ],
      },
    }),
  ]);

  const activeProjects = trackings.filter((t) => isProjectActiveForDeletion(t.status)).length;
  const escrowPayments = relatedPayments.filter(
    (p) => p.status === "FUNDED" || p.status === "AWAITING_ADMIN_APPROVAL",
  );
  const fundedEscrowCount = escrowPayments.length;
  const fundedEscrowAmount = escrowPayments.reduce((sum, p) => sum + (p.amount ?? 0), 0);
  const deletionBlockers = evaluateUserDeletionBlockers({
    activeProjects,
    fundedEscrowCount,
    fundedEscrowAmount,
    openDisputes,
    pendingWithdrawals,
    walletBalance: userWallet?.balance ?? 0,
    pendingBalance: userWallet?.pendingBalance ?? 0,
  });

  const completedPaymentsTotal = relatedPayments
    .filter((p) => p.status === "COMPLETED")
    .reduce((sum, p) => sum + (p.amount ?? 0), 0);

  return {
    user: {
      id: targetUser.id,
      firstName: targetUser.firstName,
      lastName: targetUser.lastName,
      email: targetUser.email,
      phone: targetUser.phone,
      role: targetUser.role,
      isActive: targetUser.isActive,
      isVerified: targetUser.isVerified,
      createdAt: targetUser.createdAt.toISOString(),
      location: targetUser.professionalCity || targetUser.address || null,
    },
    counts: {
      jobsPosted: ownedJobs.length,
      jobAttachments,
      proposalsAndRequests: requestIds.length,
      projectsTotal: trackings.length,
      activeProjects,
      milestones,
      workUploads,
      payments: paymentIds.length,
      invoices,
      withdrawals,
      walletTransactions,
      linkedAccounts,
      disputes: disputeIds.length,
      reviews,
      conversations: conversationIds.length + socketConversationIds.length,
      messages: msgCount + socketMsgCount,
      notifications,
      verificationRecords: docReviews + personaCount + proVerifCount,
      servicesListed,
      savedItems: favJobs + savedPros,
      storedFiles: storedFileIds.length,
      sessions,
      openDisputes,
      pendingWithdrawals,
      fundedEscrowPayments: fundedEscrowCount,
    },
    financials: {
      walletBalance: userWallet?.balance ?? 0,
      pendingBalance: userWallet?.pendingBalance ?? 0,
      completedPaymentsTotal,
    },
    highlights: {
      jobTitles: ownedJobs
        .map((j) => j.title?.trim() || `Job #${j.id}`)
        .slice(0, 5),
      projectTitles: trackings
        .map((t) => `${t.job?.title?.trim() || `Project #${t.id}`} (${t.status})`)
        .slice(0, 5),
    },
    deletionBlockers,
  };
}

export async function deleteUserAndAllRelatedData(userId: number, adminActorId: number) {
  const scope = await collectUserDeletionScope(userId);
  if (!scope) return null;

  const {
    targetUser,
    jobIds,
    requestIds,
    trackingIds,
    paymentIds,
    disputeIds,
    storedFileIds,
  } = scope;

  const softDeleted = await db.$transaction(async (tx) => {
    // 0. Safety block: never delete a user with active projects, held escrow,
    // open disputes, or pending withdrawals. Check fresh state inside the tx.
    const [txActiveProjects, txEscrowPayments, txOpenDisputes, txPendingWithdrawals, txWallet] =
      await Promise.all([
        tx.projectTracking.count({
          where: {
            OR: [
              { clientId: userId },
              { professionalId: userId },
              ...(jobIds.length > 0 ? [{ jobId: { in: jobIds } }] : []),
            ],
            status: { notIn: ["COMPLETED", "CLOSED", "CANCELLED"] },
          },
        }),
        tx.payment.findMany({
          where: {
            status: { in: ["FUNDED", "AWAITING_ADMIN_APPROVAL"] },
            OR: [
              { clientId: userId },
              { professionalId: userId },
              ...(jobIds.length > 0 ? [{ jobId: { in: jobIds } }] : []),
              ...(trackingIds.length > 0 ? [{ projectTrackingId: { in: trackingIds } }] : []),
            ],
          },
          select: { amount: true },
        }),
        tx.projectDispute.count({
          where: {
            status: { not: "RESOLVED" },
            OR: [
              { clientId: userId },
              { professionalId: userId },
              { reporterId: userId },
              ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
            ],
          },
        }),
        tx.projectWithdrawal.count({
          where: {
            status: "PENDING",
            OR: [
              { professionalId: userId },
              ...(paymentIds.length > 0 ? [{ paymentId: { in: paymentIds } }] : []),
            ],
          },
        }),
        tx.wallet.findUnique({
          where: { userId },
          select: { balance: true, pendingBalance: true },
        }),
      ]);

    const blockers = evaluateUserDeletionBlockers({
      activeProjects: txActiveProjects,
      fundedEscrowCount: txEscrowPayments.length,
      fundedEscrowAmount: txEscrowPayments.reduce((sum, p) => sum + (p.amount ?? 0), 0),
      openDisputes: txOpenDisputes,
      pendingWithdrawals: txPendingWithdrawals,
      walletBalance: txWallet?.balance ?? 0,
      pendingBalance: txWallet?.pendingBalance ?? 0,
    });
    if (blockers.blocked) {
      throw new UserDeletionBlockedError(blockers);
    }

    // Soft delete: mark delete_user = 1, deactivate account, and revoke all active sessions.
    // Zero rows or stored files are removed from PostgreSQL or disk; all data stays preserved
    // in the database while hidden everywhere on Admin and the public website.
    // NOTE: ServiceCategory is NEVER modified or deleted (AGENTS.md Rule 7).
    const updated = await tx.user.updateMany({
      where: { id: userId, deleteUser: 0 },
      data: {
        deleteUser: 1,
        isActive: false,
      },
    });
    if (updated.count === 0) {
      return null;
    }

    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.apiToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        actorId: adminActorId,
        action: "ADMIN_SOFT_DELETE_USER",
        entityType: "USER",
        entityId: String(userId),
        metadata: {
          softDeleted: true,
          deleteUser: 1,
          deletedEmail: targetUser.email,
          deletedRole: targetUser.role,
          jobsAffected: jobIds.length,
          projectsAffected: trackingIds.length,
          paymentsAffected: paymentIds.length,
          filesPreserved: storedFileIds.length,
        },
      },
    });
    return true;
  });

  if (!softDeleted) return null;

  return {
    deletedUserId: userId,
    softDeleted: true,
    deleteUser: 1,
    jobsDeleted: jobIds.length,
    projectsDeleted: trackingIds.length,
    paymentsDeleted: paymentIds.length,
    filesDeleted: 0,
  };
}
