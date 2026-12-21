"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  FileText,
  IndianRupee,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { capitalizeWords } from "@/lib/utils";

type PreviewData = {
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
  deletionBlockers?: {
    blocked: boolean;
    reasons: string[];
    message: string;
    activeProjects: number;
    fundedEscrowCount: number;
    fundedEscrowAmount: number;
    openDisputes: number;
    pendingWithdrawals: number;
  };
};

export type DeleteUserFallback = {
  id: number;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string | null;
  role: string;
  isActive?: boolean;
};

export function DeleteUserConfirmModal({
  open,
  user,
  onClose,
  onDeleted,
}: {
  open: boolean;
  user: DeleteUserFallback | null;
  onClose: () => void;
  onDeleted: (deletedSummary?: {
    userId: number;
    jobsDeleted?: number;
    projectsDeleted?: number;
    paymentsDeleted?: number;
    filesDeleted?: number;
  }) => void;
}) {
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !user?.id) {
      setPreview(null);
      setPreviewError(null);
      setDeleteError(null);
      return;
    }

    let cancelled = false;
    setLoadingPreview(true);
    setPreviewError(null);
    setDeleteError(null);

    fetch(`/api/v1/admin/users/${user.id}?deletePreview=1`, { cache: "no-store" })
      .then(async (res) => {
        const payload = (await res.json().catch(() => null)) as {
          preview?: PreviewData;
          error?: string;
        } | null;
        if (!res.ok || !payload?.preview) {
          throw new Error(payload?.error || "Unable to load user deletion summary.");
        }
        return payload.preview;
      })
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewError(
            err instanceof Error ? err.message : "Unable to load full record summary.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, user?.id]);

  if (!open || !user) return null;

  const displayUser = preview?.user ?? user;
  const fullName = capitalizeWords(`${displayUser.firstName} ${displayUser.lastName}`.trim());
  const isPro = displayUser.role === "PROFESSIONAL";
  const isDeletionBlocked = Boolean(preview?.deletionBlockers?.blocked);

  const handleConfirmDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/v1/admin/users/${user.id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
        deleted?: {
          deletedUserId: number;
          jobsDeleted: number;
          projectsDeleted: number;
          paymentsDeleted: number;
          filesDeleted: number;
        };
      } | null;

      if (!response.ok) {
        setDeleteError(data?.error || "Unable to delete user and related records.");
        return;
      }

      onDeleted({
        userId: user.id,
        jobsDeleted: data?.deleted?.jobsDeleted,
        projectsDeleted: data?.deleted?.projectsDeleted,
        paymentsDeleted: data?.deleted?.paymentsDeleted,
        filesDeleted: data?.deleted?.filesDeleted,
      });
    } catch {
      setDeleteError("Network error while deleting account. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-rose-50/70 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-700 border border-rose-200">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Delete User &amp; All Related Data?
              </h2>
              <p className="mt-0.5 text-xs text-rose-700 font-medium">
                Permanent action — every record, file, project, and transaction tied to this user will be wiped.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 disabled:opacity-50"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-sm">
          {/* User Identity Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-base font-bold text-slate-900">{fullName}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
                    isPro
                      ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                      : "bg-sky-50 text-sky-700 border-sky-200"
                  }`}
                >
                  {isPro ? "Professional" : "Client"}
                </span>
                {preview?.user && (
                  <>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                        preview.user.isActive
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {preview.user.isActive ? "Active" : "Disabled"}
                    </span>
                    {preview.user.isVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="h-3 w-3" /> Verified
                      </span>
                    )}
                  </>
                )}
              </div>
              <span className="text-xs font-mono text-slate-400">User #{displayUser.id}</span>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
              {displayUser.email && (
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                  {displayUser.email}
                </span>
              )}
              {displayUser.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  {displayUser.phone}
                </span>
              )}
              {preview?.user.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {capitalizeWords(preview.user.location)}
                </span>
              )}
              {preview?.user.createdAt && (
                <span className="text-slate-500">
                  Joined {new Date(preview.user.createdAt).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>

          {loadingPreview ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                Scanning all related records, files, projects, and financial entries…
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
                <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
                <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
              </div>
            </div>
          ) : previewError ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {previewError} You can still proceed to delete this user and all associated records.
            </div>
          ) : preview ? (
            <>
              {preview.deletionBlockers?.blocked ? (
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-900">
                  <div className="flex items-center gap-2 font-bold text-rose-900">
                    <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0" />
                    Deletion Blocked — Safety Guard Active
                  </div>
                  <p className="mt-1.5 leading-relaxed text-rose-800">
                    This user cannot be permanently deleted right now because the following items
                    are still active:
                  </p>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-5 font-semibold text-rose-900">
                    {preview.deletionBlockers.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] text-rose-800">
                    <strong>Recommended:</strong> Deactivate this account instead to immediately
                    block login, finish or settle the items above, and delete afterward.
                  </p>
                </div>
              ) : (
                (preview.financials.walletBalance > 0 ||
                  preview.financials.pendingBalance > 0 ||
                  preview.counts.disputes > 0) && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
                    <div className="flex items-center gap-2 font-bold text-amber-900">
                      <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                      High-Impact Account Data Warning
                    </div>
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                      {(preview.financials.walletBalance > 0 ||
                        preview.financials.pendingBalance > 0) && (
                        <li>
                          Wallet holds{" "}
                          <strong>
                            ₹{preview.financials.walletBalance.toLocaleString("en-IN")}
                          </strong>{" "}
                          available
                          {preview.financials.pendingBalance > 0
                            ? ` and ₹${preview.financials.pendingBalance.toLocaleString("en-IN")} pending`
                            : ""}
                          .
                        </li>
                      )}
                      {preview.counts.disputes > 0 && (
                        <li>
                          <strong>{preview.counts.disputes} resolved dispute(s)</strong> and all
                          dispute messages will be deleted.
                        </li>
                      )}
                    </ul>
                  </div>
                )
              )}

              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  All Information That Will Be Deleted
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {/* Card 1: Jobs & Projects */}
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <Briefcase className="h-3.5 w-3.5 text-indigo-600" />
                      Jobs &amp; Projects
                    </div>
                    <dl className="space-y-1 text-xs">
                      <ImpactRow label="Jobs posted" value={preview.counts.jobsPosted} />
                      <ImpactRow label="Job docs / videos" value={preview.counts.jobAttachments} />
                      <ImpactRow
                        label="Proposals & requests"
                        value={preview.counts.proposalsAndRequests}
                      />
                      <ImpactRow label="Projects" value={preview.counts.projectsTotal} />
                      <ImpactRow label="Milestones" value={preview.counts.milestones} />
                      <ImpactRow label="Work proof uploads" value={preview.counts.workUploads} />
                    </dl>
                  </div>

                  {/* Card 2: Payments & Wallet */}
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <IndianRupee className="h-3.5 w-3.5 text-emerald-600" />
                      Wallet &amp; Payments
                    </div>
                    <dl className="space-y-1 text-xs">
                      <ImpactRow
                        label="Wallet balance"
                        value={`₹${preview.financials.walletBalance.toLocaleString("en-IN")}`}
                      />
                      <ImpactRow
                        label="Payments"
                        value={`${preview.counts.payments} (₹${preview.financials.completedPaymentsTotal.toLocaleString("en-IN")})`}
                      />
                      <ImpactRow
                        label="Wallet transactions"
                        value={preview.counts.walletTransactions}
                      />
                      <ImpactRow label="Invoices" value={preview.counts.invoices} />
                      <ImpactRow label="Withdrawals" value={preview.counts.withdrawals} />
                      <ImpactRow label="Bank / UPI accounts" value={preview.counts.linkedAccounts} />
                    </dl>
                  </div>

                  {/* Card 3: Activity, Files & Auth */}
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <MessageSquare className="h-3.5 w-3.5 text-sky-600" />
                      Activity &amp; Storage
                    </div>
                    <dl className="space-y-1 text-xs">
                      <ImpactRow label="Chats" value={preview.counts.conversations} />
                      <ImpactRow label="Messages" value={preview.counts.messages} />
                      <ImpactRow label="Disputes & reviews" value={preview.counts.disputes + preview.counts.reviews} />
                      <ImpactRow
                        label="Verification records"
                        value={preview.counts.verificationRecords}
                      />
                      <ImpactRow label="Notifications" value={preview.counts.notifications} />
                      <ImpactRow
                        label="Stored files / sessions"
                        value={`${preview.counts.storedFiles} / ${preview.counts.sessions}`}
                      />
                    </dl>
                  </div>
                </div>
              </div>

              {(preview.highlights.jobTitles.length > 0 ||
                preview.highlights.projectTitles.length > 0) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-slate-700">
                    <FileText className="h-3.5 w-3.5 text-slate-500" />
                    Specific Jobs &amp; Projects Included in Deletion
                  </div>
                  {preview.highlights.jobTitles.length > 0 && (
                    <p className="text-slate-600">
                      <span className="font-semibold text-slate-800">Posted Jobs: </span>
                      {preview.highlights.jobTitles.map((t) => capitalizeWords(t)).join(" · ")}
                      {preview.counts.jobsPosted > preview.highlights.jobTitles.length
                        ? ` (+${preview.counts.jobsPosted - preview.highlights.jobTitles.length} more)`
                        : ""}
                    </p>
                  )}
                  {preview.highlights.projectTitles.length > 0 && (
                    <p className="text-slate-600">
                      <span className="font-semibold text-slate-800">Projects: </span>
                      {preview.highlights.projectTitles.map((t) => capitalizeWords(t)).join(" · ")}
                      {preview.counts.projectsTotal > preview.highlights.projectTitles.length
                        ? ` (+${preview.counts.projectsTotal - preview.highlights.projectTitles.length} more)`
                        : ""}
                    </p>
                  )}
                </div>
              )}

              <p className="text-[11px] text-slate-500">
                Service categories in the marketplace catalog remain intact and untouched. Also clears{" "}
                {preview.counts.servicesListed} service listing(s) and {preview.counts.savedItems}{" "}
                saved bookmark(s).
              </p>
            </>
          ) : null}

          {deleteError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {deleteError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50/60 px-6 py-3.5">
          <Button
            type="button"
            variant="outline"
            className="border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            onClick={onClose}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={deleting || loadingPreview || isDeletionBlocked}
            onClick={() => void handleConfirmDelete()}
            className="gap-1.5 bg-rose-600 text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {deleting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Deleting All Records…
              </>
            ) : isDeletionBlocked ? (
              <>
                <ShieldAlert className="h-4 w-4" />
                Delete Blocked (Active Items)
              </>
            ) : (
              <>
                <Trash2 className="h-4 w-4" />
                Delete User &amp; All Data
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}

function ImpactRow({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-semibold text-slate-900 tabular-nums">{value}</dd>
    </div>
  );
}
