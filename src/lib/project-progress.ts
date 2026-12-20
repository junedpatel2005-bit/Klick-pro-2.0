import type { Prisma } from "@generated/prisma/client";
import { db } from "@/lib/db";

type DbClient = Prisma.TransactionClient | typeof db;

/**
 * Recomputes a project's percentage progress from its milestones and status,
 * preventing `project_tracking.progress` from getting stuck at an old manual value.
 */
export async function recomputeProjectProgress(
  client: DbClient,
  trackingId: number,
  options?: { statusOverride?: string },
): Promise<number> {
  const [tracking, milestones] = await Promise.all([
    client.projectTracking.findUnique({
      where: { id: trackingId },
      select: { progress: true, status: true },
    }),
    client.projectMilestone.findMany({
      where: { trackingId },
      select: { status: true },
    }),
  ]);
  if (!tracking) return 0;

  const effectiveStatus = options?.statusOverride ?? tracking.status;
  if (effectiveStatus === "COMPLETED" || effectiveStatus === "CLOSED") {
    if (tracking.progress !== 100) {
      await client.projectTracking.update({
        where: { id: trackingId },
        data: { progress: 100 },
      });
    }
    return 100;
  }

  const activeMilestones = milestones.filter((m) => m.status !== "CANCELLED");
  const total = activeMilestones.length;
  let computed = tracking.progress;

  if (total > 0) {
    const doneCount = activeMilestones.filter(
      (m) => m.status === "APPROVED" || m.status === "COMPLETED",
    ).length;
    const milestonePct = Math.round((doneCount / total) * 100);
    if (effectiveStatus === "FINAL_WORK_SUBMITTED") {
      computed = Math.max(milestonePct, 95);
    } else if (effectiveStatus === "AWAITING_PROFESSIONAL_CONFIRMATION") {
      computed = Math.max(milestonePct, 98);
    } else {
      computed = Math.max(tracking.progress, milestonePct);
    }
  } else if (effectiveStatus === "FINAL_WORK_SUBMITTED") {
    computed = Math.max(tracking.progress, 95);
  } else if (effectiveStatus === "AWAITING_PROFESSIONAL_CONFIRMATION") {
    computed = Math.max(tracking.progress, 98);
  }

  computed = Math.max(0, Math.min(100, computed));
  if (computed !== tracking.progress) {
    await client.projectTracking.update({
      where: { id: trackingId },
      data: { progress: computed },
    });
  }
  return computed;
}
