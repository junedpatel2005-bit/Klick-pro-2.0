"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Music,
  Paperclip,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type JobAttachmentItem = {
  id: number;
  fileName: string;
  fileType?: string | null;
  fileSize?: number | null;
  previewUrl?: string | null;
};

type AttachmentKind = "video" | "image" | "pdf" | "audio" | "text" | "document";

function getAttachmentKind(fileName: string, fileType?: string | null): AttachmentKind {
  const mime = (fileType ?? "").toLowerCase();
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";

  if (mime.startsWith("video/") || ["mp4", "webm", "mov", "m4v", "avi", "mkv"].includes(ext)) {
    return "video";
  }
  if (
    mime.startsWith("image/") ||
    ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg"].includes(ext)
  ) {
    return "image";
  }
  if (mime === "application/pdf" || ext === "pdf") {
    return "pdf";
  }
  if (mime.startsWith("audio/") || ["mp3", "wav", "m4a", "ogg"].includes(ext)) {
    return "audio";
  }
  if (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    ["txt", "csv", "json", "md", "log"].includes(ext)
  ) {
    return "text";
  }
  return "document";
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildDownloadHref(previewUrl: string): string {
  return `${previewUrl}${previewUrl.includes("?") ? "&" : "?"}download=1`;
}

function TextPreviewSnippet({ url }: { url: string }) {
  const [content, setContent] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(url)
      .then((res) => (res.ok ? res.text() : ""))
      .then((text) => {
        if (!active) return;
        setContent(text.slice(0, 1200));
      })
      .catch(() => {
        if (active) setContent("");
      });
    return () => {
      active = false;
    };
  }, [url]);

  if (content === null) {
    return (
      <div className="h-24 animate-pulse rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
        Loading preview…
      </div>
    );
  }

  return (
    <pre className="max-h-40 overflow-auto rounded-lg border border-border/70 bg-muted/35 p-3 font-mono text-xs leading-relaxed text-foreground/85 whitespace-pre-wrap break-words">
      {content || "Empty text file."}
    </pre>
  );
}

export function JobAttachmentsViewer({
  attachments,
  canDownload,
  alwaysShow = true,
  title = "Attachments & Previews",
  headerAction,
}: {
  attachments: JobAttachmentItem[];
  canDownload: boolean;
  alwaysShow?: boolean;
  title?: string;
  headerAction?: ReactNode;
}) {
  const [expandedItem, setExpandedItem] = useState<JobAttachmentItem | null>(null);

  if (!alwaysShow && attachments.length === 0) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-border/80 bg-card p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-foreground">
            <Paperclip className="h-4 w-4 text-primary" />
            {title} ({attachments.length})
          </h2>
          {attachments.length > 0 && !canDownload && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Lock className="h-3 w-3 text-amber-600" />
              Live previews are open to everyone. Downloads unlock for the professional selected for this job.
            </p>
          )}
        </div>
        {headerAction}
      </div>

      {attachments.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-4 text-xs text-muted-foreground">
          No documents, images, or videos attached to this job.
        </div>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {attachments.map((attachment) => {
            const kind = getAttachmentKind(attachment.fileName, attachment.fileType);
            const ext = attachment.fileName.split(".").pop()?.toUpperCase() || "FILE";
            const previewUrl = attachment.previewUrl ?? null;
            const sizeLabel = formatFileSize(attachment.fileSize);
            const spanFull = kind === "video" || kind === "pdf";

            return (
              <article
                key={attachment.id}
                className={`flex flex-col justify-between overflow-hidden rounded-xl border border-border/80 bg-background shadow-2xs ${
                  spanFull ? "sm:col-span-2" : ""
                }`}
              >
                {/* Live Inline Preview Always Rendered */}
                <div className="bg-muted/25 p-3">
                  {kind === "video" && previewUrl ? (
                    <video
                      src={previewUrl}
                      controls
                      preload="metadata"
                      controlsList={canDownload ? undefined : "nodownload"}
                      onContextMenu={(e) => {
                        if (!canDownload) e.preventDefault();
                      }}
                      className="max-h-80 w-full rounded-lg bg-black"
                    />
                  ) : kind === "image" && previewUrl ? (
                    <button
                      type="button"
                      onClick={() => setExpandedItem(attachment)}
                      onContextMenu={(e) => {
                        if (!canDownload) e.preventDefault();
                      }}
                      className="group relative block w-full overflow-hidden rounded-lg border border-border/60 bg-muted/40 text-left cursor-pointer"
                    >
                      <img
                        src={previewUrl}
                        alt={attachment.fileName}
                        className="h-48 w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/65 px-2 py-1 text-[11px] font-medium text-white opacity-90">
                        <Maximize2 className="h-3 w-3" /> Preview
                      </span>
                    </button>
                  ) : kind === "pdf" && previewUrl ? (
                    <div className="space-y-2">
                      <iframe
                        src={canDownload ? previewUrl : `${previewUrl}#toolbar=0&navpanes=0`}
                        title={attachment.fileName}
                        className="h-64 w-full rounded-lg border border-border/70 bg-white"
                      />
                    </div>
                  ) : kind === "audio" && previewUrl ? (
                    <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-card p-3">
                      <Music className="h-5 w-5 shrink-0 text-amber-600" />
                      <audio
                        src={previewUrl}
                        controls
                        controlsList={canDownload ? undefined : "nodownload"}
                        onContextMenu={(e) => {
                          if (!canDownload) e.preventDefault();
                        }}
                        className="w-full"
                      />
                    </div>
                  ) : kind === "text" && previewUrl ? (
                    <TextPreviewSnippet url={previewUrl} />
                  ) : (
                    <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-card/70 px-3.5 py-4">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
                        {ext.slice(0, 4)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-muted-foreground">
                          {attachment.fileType || `${ext} Document`}
                        </p>
                        <p className="text-xs text-muted-foreground/85 mt-0.5">
                          Inline preview badge · {ext} file ready
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Metadata + Download Guard Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    {kind === "video" ? (
                      <Film className="h-4 w-4 shrink-0 text-indigo-600" />
                    ) : kind === "image" ? (
                      <ImageIcon className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : kind === "audio" ? (
                      <Music className="h-4 w-4 shrink-0 text-amber-600" />
                    ) : (
                      <FileText className="h-4 w-4 shrink-0 text-primary" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {attachment.fileName}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {ext}
                        {sizeLabel ? ` · ${sizeLabel}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {previewUrl && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => setExpandedItem(attachment)}
                      >
                        <Maximize2 className="mr-1 h-3 w-3" />
                        Expand
                      </Button>
                    )}

                    {previewUrl && canDownload ? (
                      <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-xs">
                        <a href={buildDownloadHref(previewUrl)} download={attachment.fileName}>
                          <Download className="mr-1 h-3 w-3" />
                          Download
                        </a>
                      </Button>
                    ) : (
                      <span
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-border/70 bg-muted/50 px-2 text-[11px] font-medium text-muted-foreground"
                        title="Only the client, admin, or the professional selected for this job can download attachments."
                      >
                        <Lock className="h-3 w-3" />
                        Selected professional only
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(expandedItem)} onOpenChange={(open) => !open && setExpandedItem(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate">{expandedItem?.fileName}</DialogTitle>
            <DialogDescription>
              {expandedItem?.fileType || "Attachment preview"}
              {expandedItem?.fileSize ? ` · ${formatFileSize(expandedItem.fileSize)}` : ""}
            </DialogDescription>
          </DialogHeader>
          {expandedItem?.previewUrl && (
            <div className="mt-2 overflow-hidden rounded-xl border border-border bg-muted/30">
              {(() => {
                const kind = getAttachmentKind(expandedItem.fileName, expandedItem.fileType);
                if (kind === "video") {
                  return (
                    <video
                      src={expandedItem.previewUrl}
                      controls
                      autoPlay
                      controlsList={canDownload ? undefined : "nodownload"}
                      onContextMenu={(e) => {
                        if (!canDownload) e.preventDefault();
                      }}
                      className="max-h-[75vh] w-full bg-black"
                    />
                  );
                }
                if (kind === "image") {
                  return (
                    <img
                      src={expandedItem.previewUrl}
                      alt={expandedItem.fileName}
                      onContextMenu={(e) => {
                        if (!canDownload) e.preventDefault();
                      }}
                      className="mx-auto max-h-[75vh] w-auto object-contain"
                    />
                  );
                }
                if (kind === "pdf") {
                  return (
                    <iframe
                      src={
                        canDownload
                          ? expandedItem.previewUrl
                          : `${expandedItem.previewUrl}#toolbar=0&navpanes=0`
                      }
                      title={expandedItem.fileName}
                      className="h-[75vh] w-full bg-white"
                    />
                  );
                }
                if (kind === "audio") {
                  return (
                    <div className="p-6">
                      <audio
                        src={expandedItem.previewUrl}
                        controls
                        controlsList={canDownload ? undefined : "nodownload"}
                        className="w-full"
                      />
                    </div>
                  );
                }
                if (kind === "text") {
                  return (
                    <div className="p-4">
                      <TextPreviewSnippet url={expandedItem.previewUrl} />
                    </div>
                  );
                }
                return (
                  <div className="flex flex-col items-center justify-center p-10 text-center">
                    <FileText className="h-12 w-12 text-muted-foreground" />
                    <p className="mt-3 text-sm font-semibold text-foreground">
                      {expandedItem.fileName}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {canDownload
                        ? "Use Download below to open this document locally."
                        : "Download unlocks once you are selected for this job."}
                    </p>
                  </div>
                );
              })()}
            </div>
          )}
          <div className="mt-2 flex items-center justify-end gap-2">
            {expandedItem?.previewUrl && canDownload ? (
              <Button asChild size="sm">
                <a href={buildDownloadHref(expandedItem.previewUrl)} download={expandedItem.fileName}>
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Download File
                </a>
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                <Lock className="h-3.5 w-3.5" />
                Download unlocked only for the selected professional
              </span>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
