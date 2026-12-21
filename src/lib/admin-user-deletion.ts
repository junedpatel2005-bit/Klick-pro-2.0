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
    db.user.findUnique({
      where: { id: userId },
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
    userWallet,
    paymentIds,
    disputeIds,
    conversationIds,
    socketConversationIds,
    storedFileIds,
    storageKeys,
  } = scope;

  await db.$transaction(async (tx) => {
    // 0. Safety block: never delete a user with active projects, held escrow,
    // open disputes, or pending withdrawals. Check fresh state inside the tx.
    const [txActiveProjects, txEscrowPayments, txOpenDisputes, txPendingWithdrawals] =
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
      ]);

    const blockers = evaluateUserDeletionBlockers({
      activeProjects: txActiveProjects,
      fundedEscrowCount: txEscrowPayments.length,
      fundedEscrowAmount: txEscrowPayments.reduce((sum, p) => sum + (p.amount ?? 0), 0),
      openDisputes: txOpenDisputes,
      pendingWithdrawals: txPendingWithdrawals,
    });
    if (blockers.blocked) {
      throw new UserDeletionBlockedError(blockers);
    }

    // 1. Disputes & dispute messages (ProjectDispute has onDelete: Restrict on users/trackings/milestones)
    await tx.projectDisputeMessage.deleteMany({
      where: {
        OR: [
          { senderId: userId },
          { recipientId: userId },
          ...(disputeIds.length > 0 ? [{ disputeId: { in: disputeIds } }] : []),
        ],
      },
    });
    if (disputeIds.length > 0) {
      await tx.projectDispute.deleteMany({
        where: { id: { in: disputeIds } },
      });
    }

    // 2. Financial dependents (Invoice, ProjectWithdrawal, WalletTransaction, Payment, Wallet)
    await tx.invoice.deleteMany({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(paymentIds.length > 0 ? [{ paymentId: { in: paymentIds } }] : []),
        ],
      },
    });
    await tx.projectWithdrawal.deleteMany({
      where: {
        OR: [
          { professionalId: userId },
          ...(paymentIds.length > 0 ? [{ paymentId: { in: paymentIds } }] : []),
        ],
      },
    });
    if (userWallet || paymentIds.length > 0) {
      await tx.walletTransaction.deleteMany({
        where: {
          OR: [
            ...(userWallet ? [{ walletId: userWallet.id }] : []),
            ...(paymentIds.length > 0 ? [{ paymentId: { in: paymentIds } }] : []),
          ],
        },
      });
    }
    if (paymentIds.length > 0) {
      await tx.payment.deleteMany({
        where: { id: { in: paymentIds } },
      });
    }
    if (userWallet) {
      await tx.wallet.deleteMany({ where: { id: userWallet.id } });
    }

    // 3. Project tracking dependents
    if (trackingIds.length > 0) {
      await tx.projectWorkUpload.deleteMany({
        where: { trackingId: { in: trackingIds } },
      });
    }
    await tx.projectTimelineEvent.deleteMany({
      where: {
        OR: [
          { actorId: userId },
          ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
        ],
      },
    });
    await tx.projectCompletionRequest.deleteMany({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
        ],
      },
    });
    await tx.projectRevisionRequest.deleteMany({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
        ],
      },
    });
    await tx.projectReviewRequest.deleteMany({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
        ],
      },
    });
    await tx.projectReview.deleteMany({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
        ],
      },
    });
    await tx.projectTransaction.deleteMany({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
        ],
      },
    });
    await tx.projectMilestone.deleteMany({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          ...(trackingIds.length > 0 ? [{ trackingId: { in: trackingIds } }] : []),
        ],
      },
    });
    await tx.projectNegotiation.deleteMany({
      where: {
        OR: [
          { clientId: userId },
          { professionalId: userId },
          { senderId: userId },
          ...(requestIds.length > 0 ? [{ requestId: { in: requestIds } }] : []),
          ...(jobIds.length > 0 ? [{ jobId: { in: jobIds } }] : []),
        ],
      },
    });

    if (trackingIds.length > 0) {
      await tx.projectTracking.deleteMany({
        where: { id: { in: trackingIds } },
      });
    }
    if (requestIds.length > 0) {
      await tx.projectRequest.deleteMany({
        where: { id: { in: requestIds } },
      });
    }

    // 4. Client jobs & saved/favorite relationships
    await tx.favoriteJob.deleteMany({
      where: {
        OR: [{ userId }, ...(jobIds.length > 0 ? [{ jobId: { in: jobIds } }] : [])],
      },
    });
    await tx.savedProfessional.deleteMany({
      where: { OR: [{ userId }, { professionalId: userId }] },
    });
    if (jobIds.length > 0) {
      await tx.clientJobAttachment.deleteMany({ where: { jobId: { in: jobIds } } });
      await tx.clientJobMilestone.deleteMany({ where: { jobId: { in: jobIds } } });
      await tx.clientJob.deleteMany({ where: { id: { in: jobIds } } });
    }

    // 5. Messaging & Calls
    await tx.callSession.deleteMany({
      where: {
        OR: [
          { startedBy: userId },
          ...(socketConversationIds.length > 0
            ? [{ conversationId: { in: socketConversationIds } }]
            : []),
        ],
      },
    });
    await tx.socketMessage.deleteMany({
      where: {
        OR: [
          { senderId: userId },
          { receiverId: userId },
          ...(socketConversationIds.length > 0
            ? [{ conversationId: { in: socketConversationIds } }]
            : []),
        ],
      },
    });
    await tx.socketConversationClear.deleteMany({
      where: {
        OR: [
          { userId },
          ...(socketConversationIds.length > 0
            ? [{ conversationId: { in: socketConversationIds } }]
            : []),
        ],
      },
    });
    if (socketConversationIds.length > 0) {
      await tx.socketConversation.deleteMany({
        where: { id: { in: socketConversationIds } },
      });
    }
    await tx.message.deleteMany({
      where: {
        OR: [
          { senderId: userId },
          ...(conversationIds.length > 0 ? [{ conversationId: { in: conversationIds } }] : []),
        ],
      },
    });
    if (conversationIds.length > 0) {
      await tx.messageConversation.deleteMany({
        where: { id: { in: conversationIds } },
      });
    }

    // 6. Notifications, tokens, verification, profile, services, files & audit logs
    // NOTE: ServiceCategory is NEVER modified or deleted (AGENTS.md Rule 7).
    await tx.userNotification.deleteMany({ where: { userId } });
    await tx.userNotificationState.deleteMany({ where: { userId } });
    await tx.apiToken.deleteMany({ where: { userId } });
    await tx.browserSubscription.deleteMany({ where: { userId } });
    if (targetUser.phone) {
      await tx.otpCode.deleteMany({ where: { phone: targetUser.phone } });
    }
    await tx.verificationDocumentReview.deleteMany({ where: { userId } });
    await tx.personaVerification.deleteMany({ where: { userId } });
    await tx.professionalVerification.deleteMany({ where: { userId } });
    await tx.service.deleteMany({ where: { professionalId: userId } });
    await tx.clientProfile.deleteMany({ where: { userId } });
    await tx.userLinkedAccount.deleteMany({ where: { userId } });
    await tx.session.deleteMany({ where: { userId } });
    if (storedFileIds.length > 0) {
      await tx.storedFile.deleteMany({ where: { id: { in: storedFileIds } } });
    }
    await tx.auditLog.deleteMany({
      where: {
        OR: [
          { actorId: userId },
          { entityType: "USER", entityId: String(userId) },
        ],
      },
    });

    // 7. Delete user root row & record admin audit log
    await tx.user.delete({ where: { id: userId } });

    await tx.auditLog.create({
      data: {
        actorId: adminActorId,
        action: "ADMIN_DELETE_USER",
        entityType: "USER",
        entityId: String(userId),
        metadata: {
          deletedEmail: targetUser.email,
          deletedRole: targetUser.role,
          jobsDeleted: jobIds.length,
          projectsDeleted: trackingIds.length,
          paymentsDeleted: paymentIds.length,
          filesDeleted: storedFileIds.length,
        },
      },
    });
  });

  // Remove physical stored files outside the database transaction
  if (storageKeys.length > 0) {
    await Promise.allSettled(storageKeys.map((key) => removeProjectFile(key)));
  }

  return {
    deletedUserId: userId,
    jobsDeleted: jobIds.length,
    projectsDeleted: trackingIds.length,
    paymentsDeleted: paymentIds.length,
    filesDeleted: storageKeys.length,
  };
}
