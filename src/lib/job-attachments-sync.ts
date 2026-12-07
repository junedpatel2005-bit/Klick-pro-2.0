import { db } from "@/lib/db";
import { maxJobAttachments, removeProjectFile } from "@/lib/project-file-storage";

export async function syncJobAttachments(
  jobId: number,
  clientUserId: number,
  storedFileIds: number[],
) {
  const uniqueIds = [...new Set(storedFileIds.filter((id) => Number.isSafeInteger(id) && id > 0))].slice(
    0,
    maxJobAttachments,
  );

  const existing = await db.clientJobAttachment.findMany({
    where: { jobId },
    include: { storedFile: { select: { id: true, storageKey: true } } },
  });

  const keepSet = new Set(uniqueIds);
  const removed = existing.filter(
    (att) => !att.storedFileId || !keepSet.has(att.storedFileId),
  );

  if (removed.length > 0) {
    await db.clientJobAttachment.deleteMany({
      where: { id: { in: removed.map((r) => r.id) } },
    });

    for (const att of removed) {
      if (!att.storedFile) continue;
      const stillReferenced = await db.clientJobAttachment.count({
        where: { storedFileId: att.storedFile.id },
      });
      if (stillReferenced === 0) {
        await db.storedFile.deleteMany({ where: { id: att.storedFile.id } });
        await removeProjectFile(att.storedFile.storageKey).catch(() => undefined);
      }
    }
  }

  const existingStoredIds = new Set(
    existing.map((att) => att.storedFileId).filter((id): id is number => id !== null),
  );
  const missingIds = uniqueIds.filter((id) => !existingStoredIds.has(id));
  if (missingIds.length === 0) return;

  const validStoredFiles = await db.storedFile.findMany({
    where: {
      id: { in: missingIds },
      ownerId: clientUserId,
      purpose: { in: ["job-attachment-draft", `job-attachment:${jobId}`] },
    },
  });

  if (validStoredFiles.length === 0) return;

  await db.clientJobAttachment.createMany({
    data: validStoredFiles.map((file) => ({
      jobId,
      storedFileId: file.id,
      fileName: file.fileName,
      fileType: file.mimeType,
      fileSize: file.sizeBytes,
      previewUrl: `/api/marketplace/job-files/${file.id}`,
    })),
  });

  await db.storedFile.updateMany({
    where: { id: { in: validStoredFiles.map((f) => f.id) } },
    data: { purpose: `job-attachment:${jobId}` },
  });
}

export async function cleanupJobStoredFiles(jobId: number) {
  const attachments = await db.clientJobAttachment.findMany({
    where: { jobId, storedFileId: { not: null } },
    include: { storedFile: { select: { id: true, storageKey: true } } },
  });

  for (const att of attachments) {
    if (!att.storedFile) continue;
    const refs = await db.clientJobAttachment.count({
      where: { storedFileId: att.storedFile.id, jobId: { not: jobId } },
    });
    if (refs === 0) {
      await db.storedFile.deleteMany({ where: { id: att.storedFile.id } });
      await removeProjectFile(att.storedFile.storageKey).catch(() => undefined);
    }
  }
}
