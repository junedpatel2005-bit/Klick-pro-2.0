import "server-only";
import type { Prisma } from "@generated/prisma/client";

export const MAX_PROJECT_REOPENS = 3;

export class MaxReopensReachedError extends Error {
  public readonly code = "MAX_REOPENS_REACHED" as const;

  constructor(maxReopens = MAX_PROJECT_REOPENS) {
    super(
      `This job has reached the maximum limit of ${maxReopens} reopens. Please create a new job contract for further work.`,
    );
    this.name = "MaxReopensReachedError";
  }
}

export function countReopenMarkers(description: string | null | undefined): number {
  return description?.match(/\[REOPENED:/g)?.length ?? 0;
}

/**
 * Atomically reserves one reopen slot for a job inside a Prisma transaction.
 * Rejects cleanly when `reopen_count` (or historical `[REOPENED:` marker count)
 * has already reached `MAX_PROJECT_REOPENS`, preventing concurrent race bypasses.
 */
export async function claimProjectReopenSlot(
  tx: Prisma.TransactionClient,
  jobId: number,
): Promise<{ reopenCount: number }> {
  const current = await tx.clientJob.findUnique({
    where: { id: jobId },
    select: { reopenCount: true, description: true },
  });

  if (!current) {
    throw new Error("Job not found.");
  }

  const markerCount = countReopenMarkers(current.description);
  const effectiveCount = Math.max(current.reopenCount, markerCount);

  if (effectiveCount >= MAX_PROJECT_REOPENS) {
    throw new MaxReopensReachedError(MAX_PROJECT_REOPENS);
  }

  // Sync floor if historical markers exceed the stored column before atomic increment
  if (markerCount > current.reopenCount) {
    await tx.clientJob.updateMany({
      where: { id: jobId, reopenCount: current.reopenCount },
      data: { reopenCount: effectiveCount },
    });
  }

  const claimed = await tx.clientJob.updateMany({
    where: {
      id: jobId,
      reopenCount: { lt: MAX_PROJECT_REOPENS },
    },
    data: {
      reopenCount: { increment: 1 },
    },
  });

  if (claimed.count !== 1) {
    throw new MaxReopensReachedError(MAX_PROJECT_REOPENS);
  }

  const updated = await tx.clientJob.findUnique({
    where: { id: jobId },
    select: { reopenCount: true },
  });

  return { reopenCount: updated?.reopenCount ?? effectiveCount + 1 };
}
