"use client";

import { useRef, useState } from "react";
import {
  Eye,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Paperclip,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { JobFormAttachment } from "@/lib/client-job-form";

const MAX_FILES = 10;
const MAX_FILE_BYTES = 100 * 1024 * 1024;

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getKind(fileName: string, fileType?: string | null) {
  const mime = (fileType ?? "").toLowerCase();
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (mime.startsWith("video/") || ["mp4", "webm", "mov", "m4v", "avi", "mkv"].includes(ext)) {
    return "video";
  }
  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif", "bmp"].includes(ext)) {
    return "image";
  }
  if (mime === "application/pdf" || ext === "pdf") {
    return "pdf";
  }
  if (mime.startsWith("audio/") || ["mp3", "wav", "m4a", "ogg"].includes(ext)) {
    return "audio";
  }
  return "document";
}

export function JobDocumentsUploader({
  attachments,
  onChange,
  onUploadingChange,
}: {
  attachments: JobFormAttachment[];
  onChange: (next: JobFormAttachment[]) => void;
  onUploadingChange?: (uploading: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<JobFormAttachment | null>(null);

  const setBusy = (busy: boolean) => {
    setUploading(busy);
    onUploadingChange?.(busy);
  };

  async function handleFiles(fileList: FileList | File[]) {
    const selected = Array.from(fileList);
    if (selected.length === 0) return;

    setError(null);
    if (attachments.length + selected.length > MAX_FILES) {
      setError(`You can attach up to ${MAX_FILES} files per job.`);
      return;
    }

    const oversized = selected.find((f) => f.size > MAX_FILE_BYTES);
    if (oversized) {
      setError(`${oversized.name} exceeds the 100 MB per-file limit.`);
      return;
    }

    setBusy(true);
    try {
      const form = new FormData();
      selected.forEach((file) => form.append("files", file));
      const response = await fetch("/api/v1/client/job-files", {
        method: "POST",
        body: form,
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
        attachments?: Array<{
          storedFileId: number;
          fileName: string;
          fileType: string;
          fileSize: number;
          previewUrl: string;
        }>;
      } | null;

      if (response.status === 413) {
        setError("The selected file is too large for the server upload limit. Please try a smaller file.");
        return;
      }
      if (!response.ok || !data?.attachments) {
        setError(data?.error || "Unable to upload the selected files.");
        return;
      }

      const uploaded: JobFormAttachment[] = data.attachments.map((item) => ({
        storedFileId: item.storedFileId,
        fileName: item.fileName,
        fileType: item.fileType,
        fileSize: item.fileSize,
        previewUrl: item.previewUrl,
        isDraftUpload: true,
      }));
      onChange([...attachments, ...uploaded]);
    } catch {
      setError("Network error while uploading files. Please try again.");
    } finally {
      setBusy(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  async function handleRemove(index: number) {
    const target = attachments[index];
    if (!target) return;
    const next = attachments.filter((_, idx) => idx !== index);
    onChange(next);
    if (target.isDraftUpload && target.storedFileId) {
      void fetch(`/api/v1/client/job-files/${target.storedFileId}`, {
        method: "DELETE",
      }).catch(() => undefined);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-sm font-medium text-foreground flex items-center gap-1.5">
          <Paperclip className="h-4 w-4 text-primary" />
          <span>Documents, photos &amp; videos</span>
          <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
            Optional
          </span>
        </label>
      </div>

      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          if (!uploading) inputRef.current?.click();
        }}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !uploading) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!uploading && e.dataTransfer.files?.length) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition cursor-pointer ${
          dragging
            ? "border-primary bg-primary/5"
            : "border-border/80 bg-muted/25 hover:border-primary/50 hover:bg-muted/40"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleFiles(e.target.files);
            }
          }}
        />
        {uploading ? (
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <Loader2 className="h-4 w-4 animate-spin" />
            Uploading files…
          </div>
        ) : (
          <>
            <UploadCloud className="h-6 w-6 text-primary/80" />
            <p className="mt-1.5 text-sm font-medium text-foreground">
              Drop files here or <span className="text-primary underline">browse</span>
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Attach briefs, floor plans, PDFs, spreadsheets, photos, or walkthrough videos
            </p>
          </>
        )}
      </div>

      {error && <p className="text-xs font-medium text-destructive">{error}</p>}

      {attachments.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {attachments.map((att, index) => {
            const kind = getKind(att.fileName, att.fileType);
            const ext = att.fileName.split(".").pop()?.toUpperCase() || "FILE";
            return (
              <div
                key={`${att.storedFileId}-${index}`}
                className="flex items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-background p-2.5 shadow-2xs"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-border/70 bg-muted/50 text-primary">
                    {kind === "image" && att.previewUrl ? (
                      <img
                        src={att.previewUrl}
                        alt={att.fileName}
                        className="h-full w-full object-cover"
                      />
                    ) : kind === "video" ? (
                      <Film className="h-4 w-4 text-indigo-600" />
                    ) : kind === "image" ? (
                      <ImageIcon className="h-4 w-4 text-emerald-600" />
                    ) : kind === "audio" ? (
                      <Music className="h-4 w-4 text-amber-600" />
                    ) : (
                      <FileText className="h-4 w-4 text-primary" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">{att.fileName}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {ext}
                      {att.fileSize ? ` · ${formatBytes(att.fileSize)}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {att.previewUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-primary"
                      title="Preview"
                      onClick={() => setPreviewItem(att)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                    title="Remove file"
                    onClick={() => void handleRemove(index)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(previewItem)} onOpenChange={(open) => !open && setPreviewItem(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="truncate">{previewItem?.fileName}</DialogTitle>
            <DialogDescription>
              {previewItem?.fileType || "File preview"}
              {previewItem?.fileSize ? ` · ${formatBytes(previewItem.fileSize)}` : ""}
            </DialogDescription>
          </DialogHeader>
          {previewItem?.previewUrl && (
            <div className="mt-2 overflow-hidden rounded-xl border border-border bg-muted/30">
              {(() => {
                const kind = getKind(previewItem.fileName, previewItem.fileType);
                if (kind === "video") {
                  return (
                    <video
                      src={previewItem.previewUrl}
                      controls
                      className="max-h-[70vh] w-full bg-black"
                    />
                  );
                }
                if (kind === "image") {
                  return (
                    <img
                      src={previewItem.previewUrl}
                      alt={previewItem.fileName}
                      className="mx-auto max-h-[70vh] w-auto object-contain"
                    />
                  );
                }
                if (kind === "audio") {
                  return (
                    <div className="p-6">
                      <audio src={previewItem.previewUrl} controls className="w-full" />
                    </div>
                  );
                }
                if (kind === "pdf") {
                  return (
                    <iframe
                      src={previewItem.previewUrl}
                      title={previewItem.fileName}
                      className="h-[70vh] w-full bg-white"
                    />
                  );
                }
                return (
                  <div className="flex flex-col items-center justify-center p-8 text-center">
                    <FileText className="h-10 w-10 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium text-foreground">
                      {previewItem.fileName}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Attached and ready to publish with this job.
                    </p>
                  </div>
                );
              })()}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
