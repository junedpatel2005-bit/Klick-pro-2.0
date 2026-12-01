"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  LEGAL_DOCUMENT_META,
  type LegalDocumentData,
  type LegalDocumentKey,
  type LegalDocumentsMap,
} from "@/lib/legal-content";

interface LegalDocumentDialogProps {
  document: LegalDocumentKey | null;
  onClose: () => void;
}

function emptyDocs(): LegalDocumentsMap {
  return {
    terms: {
      slug: "terms",
      eyebrow: LEGAL_DOCUMENT_META.terms.eyebrow,
      title: LEGAL_DOCUMENT_META.terms.defaultTitle,
      description: LEGAL_DOCUMENT_META.terms.defaultDescription,
      rules: [],
    },
    privacy: {
      slug: "privacy",
      eyebrow: LEGAL_DOCUMENT_META.privacy.eyebrow,
      title: LEGAL_DOCUMENT_META.privacy.defaultTitle,
      description: LEGAL_DOCUMENT_META.privacy.defaultDescription,
      rules: [],
    },
  };
}

/**
 * Displays live admin-managed Terms and Conditions or Privacy Policy inside a modal popup.
 */
export function LegalDocumentDialog({ document, onClose }: LegalDocumentDialogProps) {
  const [docs, setDocs] = useState<LegalDocumentsMap | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!document) return;
    let active = true;
    setLoading(true);
    fetch("/api/legal", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<LegalDocumentsMap>) : null))
      .then((data) => {
        if (active && data) setDocs(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [document]);

  const activeDoc: LegalDocumentData | null = document
    ? (docs?.[document] ?? emptyDocs()[document])
    : null;

  return (
    <Dialog open={document !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        {activeDoc ? (
          <>
            <DialogHeader className="text-left">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                {activeDoc.eyebrow}
              </p>
              <DialogTitle className="font-display text-2xl font-bold">{activeDoc.title}</DialogTitle>
              <DialogDescription>{activeDoc.description}</DialogDescription>
            </DialogHeader>
            <div className="max-h-[55dvh] space-y-3 overflow-y-auto pr-1 py-2">
              {loading && !docs ? (
                <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading latest policy rules…
                </div>
              ) : activeDoc.rules.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  No rules have been added yet by platform administrators.
                </div>
              ) : (
                activeDoc.rules.map((section) => (
                  <section
                    key={section.id}
                    className="rounded-xl border border-border bg-muted/40 p-4"
                  >
                    <h3 className="font-display text-base font-semibold text-foreground">
                      {section.title}
                    </h3>
                    <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                      {section.body}
                    </p>
                  </section>
                ))
              )}
            </div>
            <DialogFooter>
              <Button type="button" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

interface LegalConsentDialogProps {
  open: boolean;
  acceptLabel?: string;
  onAccept: () => void;
  onReject: (reason: string) => void;
}

const DEFAULT_REJECTION_REASON =
  "Registration cancelled. You must accept our Terms and Conditions and Privacy Policy to create an account on Klick-Pro.";

/**
 * Clean pre-registration consent modal loaded live from admin legal rules.
 */
export function LegalConsentDialog({
  open,
  acceptLabel = "Accept & Register",
  onAccept,
  onReject,
}: LegalConsentDialogProps) {
  const [docs, setDocs] = useState<LegalDocumentsMap | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    fetch("/api/legal", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<LegalDocumentsMap>) : null))
      .then((data) => {
        if (active && data) setDocs(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const effectiveDocs = docs ?? emptyDocs();

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onReject(DEFAULT_REJECTION_REASON)}>
      <DialogContent className="max-w-lg gap-5 p-6">
        <DialogHeader className="space-y-1.5 text-left">
          <DialogTitle className="text-xl font-semibold text-foreground">
            Terms &amp; Privacy Policy
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Please review and accept our policies below to continue creating your account.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[52dvh] space-y-3 overflow-y-auto pr-1">
          {loading && !docs ? (
            <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading policies…
            </div>
          ) : (
            (["terms", "privacy"] as const).map((key) => {
              const doc = effectiveDocs[key];

              return (
                <section
                  key={key}
                  className="rounded-lg border border-border/80 bg-muted/25 p-4"
                >
                  <h3 className="text-sm font-semibold text-foreground">{doc.title}</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">{doc.description}</p>

                  <div className="mt-2.5 space-y-2">
                    {doc.rules.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Standard Klick-Pro platform terms and data protection policies apply.
                      </p>
                    ) : (
                      doc.rules.map((rule, idx) => (
                        <div
                          key={rule.id}
                          className="rounded-md border border-border/60 bg-background px-3 py-2"
                        >
                          <p className="text-xs font-medium text-foreground">
                            {idx + 1}. {rule.title}
                          </p>
                          <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                            {rule.body}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              );
            })
          )}
        </div>

        <DialogFooter className="flex-row items-center justify-end gap-2 border-t border-border/60 pt-4">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onReject(DEFAULT_REJECTION_REASON)}
            className="text-muted-foreground hover:text-foreground"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onAccept}
            disabled={loading && !docs}
          >
            {acceptLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
