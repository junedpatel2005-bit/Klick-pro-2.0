"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminPagination } from "@/components/admin/AdminPagination";
import { capitalizeWords, formatReadableLabel } from "@/lib/utils";

type DocumentKey =
  | "governmentIdUrl"
  | "licenseUrl"
  | "certificationsJson"
  | "insuranceUrl"
  | "selfieUrl";

type Verification = {
  userId: number;
  status: "PENDING" | "REJECTED";
  updatedAt: string;
  governmentIdUrl: string | null;
  licenseUrl: string | null;
  certificationsJson: string | null;
  insuranceUrl: string | null;
  selfieUrl: string | null;
  reviews: { documentKey: DocumentKey; status: "APPROVED" | "REJECTED" }[];
  user: {
    id: number;
    firstName: string;
    lastName: string;
    email: string;
    role?: string;
    professionalCategory: string | null;
  };
};

type PersonaVerification = {
  userId: number;
  provider: string;
  providerInquiryId: string;
  providerStatus: string;
  adminStatus: string;
  documentType?: string | null;
  maskedDocument?: string | null;
  registeredName?: string | null;
  nameMatchScore?: number | null;
  rejectionReason?: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  user: Verification["user"];
};

type StatusFilter = "ALL" | "PENDING" | "APPROVED" | "REJECTED";

const docs = (item: Verification) => [
  { key: "governmentIdUrl" as const, label: "Government ID", value: item.governmentIdUrl },
  { key: "licenseUrl" as const, label: "Professional license", value: item.licenseUrl },
  { key: "certificationsJson" as const, label: "Certificates", value: item.certificationsJson },
  { key: "insuranceUrl" as const, label: "Insurance", value: item.insuranceUrl },
  { key: "selfieUrl" as const, label: "Selfie verification", value: item.selfieUrl },
];

const PROVIDER_LABELS: Record<string, string> = {
  authbridge: "AuthBridge",
  springverify: "SpringVerify",
  persona: "Persona",
};

const DOC_TYPE_LABELS: Record<string, string> = {
  DIGILOCKER: "DigiLocker",
  AADHAAR: "Aadhaar",
  PAN: "PAN",
  DL: "Driving Licence",
  PASSPORT: "Passport",
  VOTER_ID: "Voter ID",
};

const PROVIDER_DOT: Record<string, string> = {
  authbridge: "bg-amber-500",
  springverify: "bg-indigo-500",
  persona: "bg-sky-500",
};

function formatProviderName(provider: string) {
  return PROVIDER_LABELS[provider.toLowerCase()] ?? capitalizeWords(provider);
}

function formatDocumentType(docType?: string | null) {
  if (!docType) return null;
  return DOC_TYPE_LABELS[docType.toUpperCase()] ?? formatReadableLabel(docType);
}

function formatTimestamp(iso: string | null) {
  if (!iso) return { date: "—", time: "" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "—", time: "" };
  return {
    date: d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
  };
}

function getInitials(firstName: string, lastName: string) {
  return `${firstName?.[0] ?? ""}${lastName?.[0] ?? ""}`.toUpperCase() || "U";
}

function StatusBadge({ status }: { status: string }) {
  const upper = status.toUpperCase();
  const styles =
    upper === "APPROVED"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
      : upper === "REJECTED" || upper === "FAILED"
        ? "bg-rose-50 text-rose-700 border-rose-200/80"
        : "bg-amber-50 text-amber-700 border-amber-200/80";

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${styles}`}
    >
      {formatReadableLabel(status)}
    </span>
  );
}

function ProviderStatusLine({ status }: { status: string }) {
  const lower = status.toLowerCase();
  const dotColor =
    lower === "approved" || lower === "completed"
      ? "bg-emerald-500"
      : lower === "failed" || lower === "rejected"
        ? "bg-rose-500"
        : "bg-slate-400";

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
      {formatReadableLabel(status)}
    </span>
  );
}

export default function AdminVerificationsPage() {
  const [items, setItems] = useState<Verification[]>([]);
  const [personaItems, setPersonaItems] = useState<PersonaVerification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<Verification | null>(null);
  const [document, setDocument] = useState<{ label: string; value: string; owner: string } | null>(
    null,
  );
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [confirmOverall, setConfirmOverall] = useState<"APPROVED" | "REJECTED" | null>(null);
  const [confirmDoc, setConfirmDoc] = useState<{
    key: DocumentKey;
    label: string;
    status: "APPROVED" | "REJECTED";
  } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PersonaVerification | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [providerFilter, setProviderFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [page, setPage] = useState(1);
  const PAGE_SIZE = 9;
  const [personaPage, setPersonaPage] = useState(1);
  const PERSONA_PAGE_SIZE = 10;

  const notify = useCallback((text: string, tone: "success" | "error" = "success") => {
    setMessageTone(tone);
    setMessage(text);
  }, []);

  const load = useCallback(
    (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      void fetch("/api/v1/admin/verifications", { cache: "no-store" })
        .then(async (response) => {
          const body = await response.text();
          if (!response.ok) throw new Error(body || "Unable to load verification requests.");
          try {
            return JSON.parse(body) as {
              verifications?: Verification[];
              personaVerifications?: PersonaVerification[];
            };
          } catch {
            throw new Error("Verification service returned an invalid response.");
          }
        })
        .then((data) => {
          setItems(data.verifications ?? []);
          setPersonaItems(data.personaVerifications ?? []);
        })
        .catch(() => {
          setItems([]);
          notify("Verification records are temporarily unavailable. Please refresh.", "error");
        })
        .finally(() => {
          setLoading(false);
          setRefreshing(false);
        });
    },
    [notify],
  );

  useEffect(() => {
    load();
    const handleUpdate = () => load(true);
    window.addEventListener("servio:admin-verifications-update", handleUpdate);
    window.addEventListener("servio:notification", handleUpdate);
    window.addEventListener("focus", handleUpdate);
    return () => {
      window.removeEventListener("servio:admin-verifications-update", handleUpdate);
      window.removeEventListener("servio:notification", handleUpdate);
      window.removeEventListener("focus", handleUpdate);
    };
  }, [load]);

  const counts = useMemo(() => {
    const autoPending = personaItems.filter((p) => p.adminStatus === "PENDING").length;
    const autoApproved = personaItems.filter((p) => p.adminStatus === "APPROVED").length;
    const autoRejected = personaItems.filter((p) => p.adminStatus === "REJECTED").length;
    return {
      totalPending: items.length + autoPending,
      manualCount: items.length,
      autoTotal: personaItems.length,
      autoPending,
      autoApproved,
      autoRejected,
      reviewedTotal: autoApproved + autoRejected,
    };
  }, [items, personaItems]);

  const filteredPersonaItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return personaItems.filter((item) => {
      if (statusFilter !== "ALL" && item.adminStatus !== statusFilter) return false;
      if (providerFilter !== "ALL" && item.provider.toLowerCase() !== providerFilter) return false;
      if (!query) return true;
      const fullName = `${item.user.firstName} ${item.user.lastName}`.toLowerCase();
      return (
        fullName.includes(query) ||
        item.user.email.toLowerCase().includes(query) ||
        item.providerInquiryId.toLowerCase().includes(query) ||
        (item.maskedDocument ?? "").toLowerCase().includes(query) ||
        (item.registeredName ?? "").toLowerCase().includes(query)
      );
    });
  }, [personaItems, statusFilter, providerFilter, searchQuery]);

  const filteredManualItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (!query) return true;
      const fullName = `${item.user.firstName} ${item.user.lastName}`.toLowerCase();
      return (
        fullName.includes(query) ||
        item.user.email.toLowerCase().includes(query) ||
        (item.user.professionalCategory ?? "").toLowerCase().includes(query)
      );
    });
  }, [items, statusFilter, searchQuery]);

  const paginatedItems = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredManualItems.slice(start, start + PAGE_SIZE);
  }, [filteredManualItems, page]);

  const paginatedPersonaItems = useMemo(() => {
    const start = (personaPage - 1) * PERSONA_PAGE_SIZE;
    return filteredPersonaItems.slice(start, start + PERSONA_PAGE_SIZE);
  }, [filteredPersonaItems, personaPage]);

  const handleCopy = (value: string) => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopiedId(value);
      window.setTimeout(() => setCopiedId((prev) => (prev === value ? null : prev)), 1500);
    });
  };

  const decide = async (status: "APPROVED" | "REJECTED") => {
    if (!selected) return;
    const response = await fetch("/api/v1/admin/verifications", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: selected.userId, status }),
    });
    if (!response.ok) return notify("Could not update verification.", "error");
    setItems((current) => current.filter((item) => item.userId !== selected.userId));
    setSelected(null);
    notify(
      `${capitalizeWords(selected.user.firstName)}'s verification was ${status.toLowerCase()}.`,
    );
  };

  const decidePersona = async (
    item: PersonaVerification,
    status: "APPROVED" | "REJECTED",
    reason?: string,
  ) => {
    setSubmittingId(item.providerInquiryId);
    try {
      const trimmedReason = reason?.trim() || undefined;
      const response = await fetch("/api/v1/admin/verifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          userId: item.userId,
          providerInquiryId: item.providerInquiryId,
          status,
          ...(trimmedReason ? { rejectionReason: trimmedReason } : {}),
        }),
      });
      if (!response.ok) {
        notify("Could not update verification.", "error");
        return;
      }
      setPersonaItems((current) =>
        current.map((entry) =>
          entry.providerInquiryId === item.providerInquiryId
            ? {
                ...entry,
                adminStatus: status,
                rejectionReason: trimmedReason ?? null,
                reviewedAt: new Date().toISOString(),
              }
            : entry,
        ),
      );
      notify(
        `${capitalizeWords(item.user.firstName)}'s ${formatProviderName(item.provider)} check was ${status.toLowerCase()}.`,
      );
    } finally {
      setSubmittingId(null);
    }
  };

  const decideDocument = async (key: DocumentKey, status: "APPROVED" | "REJECTED") => {
    if (!selected) return;
    const response = await fetch("/api/v1/admin/verifications", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: selected.userId, documentKey: key, status }),
    });
    const data = await response.json();
    if (!response.ok) return notify("Could not update document.", "error");
    setSelected((current) =>
      current
        ? {
            ...current,
            reviews: [
              ...current.reviews.filter((review) => review.documentKey !== key),
              data.review,
            ],
          }
        : current,
    );
    setItems((current) =>
      current.map((item) =>
        item.userId === selected.userId
          ? {
              ...item,
              reviews: [
                ...item.reviews.filter((review) => review.documentKey !== key),
                data.review,
              ],
            }
          : item,
      ),
    );
  };

  const filterTabs: { id: StatusFilter; label: string; count: number }[] = [
    { id: "ALL", label: "All", count: counts.autoTotal + counts.manualCount },
    { id: "PENDING", label: "Pending", count: counts.totalPending },
    { id: "APPROVED", label: "Approved", count: counts.autoApproved },
    {
      id: "REJECTED",
      label: "Rejected",
      count: counts.autoRejected + items.filter((i) => i.status === "REJECTED").length,
    },
  ];

  const isQueueCompletelyEmpty = !loading && items.length === 0 && personaItems.length === 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">
            Verification queue
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Review automated identity checks and uploaded professional credentials.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!loading && counts.totalPending > 0 && (
            <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-amber-200/80 bg-amber-50 px-3 text-xs font-medium text-amber-800 tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              {counts.totalPending} pending review
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => load(true)}
            disabled={loading || refreshing}
            className="h-9 rounded-lg border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Stat strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/90 bg-white px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Pending review</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {loading ? "—" : counts.totalPending}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {counts.autoPending} automated · {counts.manualCount} manual
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/90 bg-white px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Automated checks</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {loading ? "—" : counts.autoTotal}
          </p>
          <p className="mt-1 text-xs text-slate-500">AuthBridge, Persona, SpringVerify</p>
        </div>
        <div className="rounded-xl border border-slate-200/90 bg-white px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Document uploads</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {loading ? "—" : counts.manualCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Waiting manual inspection</p>
        </div>
        <div className="rounded-xl border border-slate-200/90 bg-white px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Reviewed</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {loading ? "—" : counts.reviewedTotal}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {counts.autoApproved} approved · {counts.autoRejected} rejected
          </p>
        </div>
      </div>

      {/* Feedback banner */}
      {message && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            messageTone === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage("")}
            className="rounded-md p-1 opacity-70 transition-colors hover:opacity-100"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter toolbar */}
      {!isQueueCompletelyEmpty && (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200/90 bg-white p-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100/80 p-1">
            {filterTabs.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setPage(1);
                    setPersonaPage(1);
                  }}
                  className={`inline-flex h-8 items-center gap-2 rounded-md px-3 text-xs font-medium transition-colors ${
                    active
                      ? "bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? "text-slate-600" : "text-slate-400"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                  setPersonaPage(1);
                }}
                placeholder="Search name, email, or ID"
                className="h-9 rounded-lg border-slate-200 bg-white pl-9 text-sm"
              />
            </div>
            <select
              value={providerFilter}
              onChange={(e) => {
                setProviderFilter(e.target.value);
                setPersonaPage(1);
              }}
              aria-label="Filter by provider"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition-colors focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            >
              <option value="ALL">All providers</option>
              <option value="authbridge">AuthBridge</option>
              <option value="springverify">SpringVerify</option>
              <option value="persona">Persona</option>
            </select>
          </div>
        </div>
      )}

      {/* Manual Document Submissions */}
      {(loading || filteredManualItems.length > 0) && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Document submissions</h2>
            {!loading && (
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {filteredManualItems.length} waiting
              </span>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {loading &&
              [1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-slate-100" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-1/2 rounded bg-slate-100" />
                      <div className="h-3 w-2/3 rounded bg-slate-100" />
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100" />
                </div>
              ))}
            {!loading &&
              paginatedItems.map((item) => {
                const submitted = docs(item).filter((d) => d.value).length;
                return (
                  <button
                    key={item.userId}
                    type="button"
                    onClick={() => setSelected(item)}
                    className="group flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/40"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                            {getInitials(item.user.firstName, item.user.lastName)}
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-slate-900">
                              {capitalizeWords(`${item.user.firstName} ${item.user.lastName}`)}
                            </h3>
                            <p className="truncate text-xs text-slate-500">{item.user.email}</p>
                          </div>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                      <p className="mt-3 text-xs text-slate-500">
                        {item.user.professionalCategory
                          ? capitalizeWords(item.user.professionalCategory)
                          : "General professional"}
                      </p>
                    </div>

                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-slate-500">Uploaded documents</span>
                        <span className="font-mono font-medium text-slate-700 tabular-nums">
                          {submitted}/5
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-slate-800"
                          style={{ width: `${(submitted / 5) * 100}%` }}
                        />
                      </div>
                      <div className="mt-3 flex items-center justify-between text-xs font-medium text-slate-700">
                        <span>Inspect documents</span>
                        <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </div>
                  </button>
                );
              })}
          </div>

          {!loading && filteredManualItems.length > PAGE_SIZE && (
            <AdminPagination
              currentPage={page}
              totalItems={filteredManualItems.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          )}
        </section>
      )}

      {/* Automated Provider Verifications */}
      {!loading && personaItems.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Automated checks</h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {filteredPersonaItems.length} of {personaItems.length}
            </span>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
                <thead className="bg-slate-50/80">
                  <tr className="text-xs font-medium text-slate-500">
                    <th className="whitespace-nowrap px-5 py-3">Professional</th>
                    <th className="whitespace-nowrap px-4 py-3">Check</th>
                    <th className="whitespace-nowrap px-4 py-3">Matched name</th>
                    <th className="whitespace-nowrap px-4 py-3">Reference</th>
                    <th className="whitespace-nowrap px-4 py-3">Status</th>
                    <th className="whitespace-nowrap px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPersonaItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-12 text-center text-sm text-slate-500">
                        No verification checks match the current filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedPersonaItems.map((item) => {
                      const docLabel = formatDocumentType(item.documentType);
                      const ts = formatTimestamp(item.submittedAt);
                      const isPending = item.adminStatus === "PENDING";
                      const isBusy = submittingId === item.providerInquiryId;
                      const dotClass = PROVIDER_DOT[item.provider.toLowerCase()] ?? "bg-slate-400";

                      return (
                        <tr
                          key={item.providerInquiryId}
                          className="transition-colors hover:bg-slate-50/60"
                        >
                          {/* Professional */}
                          <td className="px-5 py-4 align-middle">
                            <div className="flex items-center gap-3">
                              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                                {getInitials(item.user.firstName, item.user.lastName)}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="whitespace-nowrap text-sm font-medium text-slate-900">
                                    {capitalizeWords(`${item.user.firstName} ${item.user.lastName}`)}
                                  </p>
                                  {item.user.role === "CLIENT" && (
                                    <span className="rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-700">
                                      Client
                                    </span>
                                  )}
                                </div>
                                <p className="max-w-[180px] truncate text-xs text-slate-500">
                                  {item.user.email}
                                </p>
                              </div>
                            </div>
                          </td>

                          {/* Check (Provider + Document + Masked ID) */}
                          <td className="px-4 py-4 align-middle">
                            <div className="flex items-center gap-1.5 whitespace-nowrap">
                              <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                              <span className="text-sm font-medium text-slate-900">
                                {formatProviderName(item.provider)}
                              </span>
                              {docLabel && (
                                <span className="text-xs text-slate-400">· {docLabel}</span>
                              )}
                            </div>
                            <p className="mt-0.5 whitespace-nowrap font-mono text-xs text-slate-500 tabular-nums">
                              {item.maskedDocument ?? "No document ID"}
                            </p>
                          </td>

                          {/* Matched name */}
                          <td className="px-4 py-4 align-middle">
                            {item.registeredName ? (
                              <div className="whitespace-nowrap">
                                <p className="text-sm text-slate-800">
                                  {capitalizeWords(item.registeredName)}
                                </p>
                                {item.nameMatchScore != null && (
                                  <p className="mt-0.5 font-mono text-xs text-emerald-700 tabular-nums">
                                    {item.nameMatchScore}% match
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-sm text-slate-400">—</span>
                            )}
                          </td>

                          {/* Reference + Submitted time */}
                          <td className="px-4 py-4 align-middle">
                            <div className="flex items-center gap-1.5 whitespace-nowrap">
                              <span className="font-mono text-xs text-slate-700">
                                {item.providerInquiryId}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy(item.providerInquiryId)}
                                className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                                title="Copy reference ID"
                                aria-label="Copy reference ID"
                              >
                                {copiedId === item.providerInquiryId ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                            <p className="mt-0.5 whitespace-nowrap text-xs text-slate-500 tabular-nums">
                              {ts.time ? `${ts.date} · ${ts.time}` : ts.date}
                            </p>
                          </td>

                          {/* Status (Admin + Provider) */}
                          <td className="px-4 py-4 align-middle">
                            <div className="flex flex-col items-start gap-1 whitespace-nowrap">
                              <StatusBadge status={item.adminStatus} />
                              <ProviderStatusLine status={item.providerStatus} />
                            </div>
                            {item.rejectionReason && (
                              <p
                                className="mt-1 max-w-[180px] truncate text-xs text-rose-700"
                                title={item.rejectionReason}
                              >
                                {item.rejectionReason}
                              </p>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="px-5 py-4 text-right align-middle">
                            {isPending ? (
                              <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
                                <Button
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() => void decidePersona(item, "APPROVED")}
                                  className="h-8 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800"
                                >
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setRejectTarget(item);
                                    setRejectReason("");
                                  }}
                                  className="h-8 rounded-lg border-slate-200 bg-white px-3 text-xs font-medium text-rose-700 hover:border-rose-200 hover:bg-rose-50"
                                >
                                  Reject
                                </Button>
                              </div>
                            ) : (
                              <span className="whitespace-nowrap text-xs text-slate-500 tabular-nums">
                                Reviewed{" "}
                                {item.reviewedAt
                                  ? formatTimestamp(item.reviewedAt).date
                                  : ""}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {filteredPersonaItems.length > PERSONA_PAGE_SIZE && (
              <div className="border-t border-slate-100 px-4 py-3">
                <AdminPagination
                  currentPage={personaPage}
                  totalItems={filteredPersonaItems.length}
                  pageSize={PERSONA_PAGE_SIZE}
                  onPageChange={setPersonaPage}
                />
              </div>
            )}
          </div>
        </section>
      )}

      {/* Empty state (only when both queues are empty) */}
      {isQueueCompletelyEmpty && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            No verification requests waiting
          </p>
          <p className="mt-1 text-sm text-slate-500">
            New automated checks and document submissions will appear here.
          </p>
        </div>
      )}

      {/* Reject automated check modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Reject {formatProviderName(rejectTarget.provider)} check
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {capitalizeWords(
                    `${rejectTarget.user.firstName} ${rejectTarget.user.lastName}`,
                  )}
                  {rejectTarget.maskedDocument ? ` · ${rejectTarget.maskedDocument}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4">
              <label
                htmlFor="reject-reason"
                className="text-xs font-medium text-slate-700"
              >
                Reason shown to the professional (optional)
              </label>
              <textarea
                id="reject-reason"
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="For example: Name on document does not match profile name."
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-9 rounded-lg border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                onClick={() => setRejectTarget(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className="h-9 rounded-lg bg-rose-600 text-white hover:bg-rose-700"
                disabled={submittingId === rejectTarget.providerInquiryId}
                onClick={() => {
                  const target = rejectTarget;
                  const reason = rejectReason;
                  setRejectTarget(null);
                  setRejectReason("");
                  void decidePersona(target, "REJECTED", reason);
                }}
              >
                Reject check
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Manual verification inspection modal */}
      {selected && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Professional verification</p>
                <h2 className="mt-1 font-display text-xl font-semibold text-slate-900">
                  {capitalizeWords(`${selected.user.firstName} ${selected.user.lastName}`)}
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">{selected.user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {docs(selected).map((item) => {
                const reviewStatus = selected.reviews.find(
                  (review) => review.documentKey === item.key,
                )?.status;
                return (
                  <article
                    key={item.label}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-slate-500" />
                        <p className="text-sm font-medium text-slate-900">{item.label}</p>
                      </div>
                      {reviewStatus && <StatusBadge status={reviewStatus} />}
                    </div>
                    {item.value ? (
                      <div className="mt-3 space-y-2.5">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setDocument({
                                label: item.label,
                                value: item.value!,
                                owner: capitalizeWords(
                                  `${selected.user.firstName} ${selected.user.lastName}`,
                                ),
                              })
                            }
                            className="h-8 rounded-lg border-slate-200 bg-white text-xs text-slate-700 hover:bg-slate-100"
                          >
                            <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                            View
                          </Button>
                          <Button
                            size="sm"
                            onClick={() =>
                              setConfirmDoc({
                                key: item.key,
                                label: item.label,
                                status: "APPROVED",
                              })
                            }
                            className={
                              reviewStatus === "APPROVED"
                                ? "h-8 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-700 hover:bg-emerald-100"
                                : "h-8 rounded-lg bg-slate-900 text-xs text-white hover:bg-slate-800"
                            }
                          >
                            {reviewStatus === "APPROVED" ? "Approved" : "Approve"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setConfirmDoc({
                                key: item.key,
                                label: item.label,
                                status: "REJECTED",
                              })
                            }
                            className={
                              reviewStatus === "REJECTED"
                                ? "h-8 rounded-lg border-rose-200 bg-rose-50 text-xs text-rose-700"
                                : "h-8 rounded-lg border-slate-200 bg-white text-xs text-rose-700 hover:border-rose-200 hover:bg-rose-50"
                            }
                          >
                            {reviewStatus === "REJECTED" ? "Rejected" : "Reject"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-slate-400">Not submitted</p>
                    )}
                  </article>
                );
              })}
            </div>
            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-5">
              <Button
                variant="outline"
                onClick={() => setConfirmOverall("REJECTED")}
                className="h-9 rounded-lg border-slate-200 bg-white text-rose-700 hover:border-rose-200 hover:bg-rose-50"
              >
                Reject
              </Button>
              <Button
                onClick={() => setConfirmOverall("APPROVED")}
                className="h-9 rounded-lg bg-slate-900 text-white hover:bg-slate-800"
              >
                <ShieldCheck className="mr-1.5 h-4 w-4" />
                Approve verification
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Document decision confirm */}
      {confirmDoc && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">
              {confirmDoc.status === "APPROVED" ? "Approve document?" : "Reject document?"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {confirmDoc.status === "APPROVED"
                ? `Mark "${confirmDoc.label}" as approved for ${capitalizeWords(`${selected?.user.firstName ?? ""} ${selected?.user.lastName ?? ""}`)}.`
                : `Mark "${confirmDoc.label}" as rejected for ${capitalizeWords(`${selected?.user.firstName ?? ""} ${selected?.user.lastName ?? ""}`)}.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-9 rounded-lg border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                onClick={() => setConfirmDoc(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className={
                  confirmDoc.status === "APPROVED"
                    ? "h-9 rounded-lg bg-slate-900 text-white hover:bg-slate-800"
                    : "h-9 rounded-lg bg-rose-600 text-white hover:bg-rose-700"
                }
                onClick={() => {
                  const { key, status } = confirmDoc;
                  setConfirmDoc(null);
                  void decideDocument(key, status);
                }}
              >
                {confirmDoc.status === "APPROVED" ? "Approve" : "Reject"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Overall verification confirm */}
      {confirmOverall && selected && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">
              {confirmOverall === "APPROVED" ? "Approve verification?" : "Reject verification?"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {confirmOverall === "APPROVED"
                ? `${capitalizeWords(`${selected.user.firstName} ${selected.user.lastName}`)} will be marked as a verified professional.`
                : `${capitalizeWords(`${selected.user.firstName} ${selected.user.lastName}`)}'s verification request will be rejected.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-9 rounded-lg border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                onClick={() => setConfirmOverall(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className={
                  confirmOverall === "APPROVED"
                    ? "h-9 rounded-lg bg-slate-900 text-white hover:bg-slate-800"
                    : "h-9 rounded-lg bg-rose-600 text-white hover:bg-rose-700"
                }
                onClick={() => {
                  const status = confirmOverall;
                  setConfirmOverall(null);
                  void decide(status);
                }}
              >
                {confirmOverall === "APPROVED" ? "Approve" : "Reject"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Document viewer modal */}
      {document && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Document review</p>
                <h2 className="mt-1 font-display text-lg font-semibold text-slate-900">
                  {document.label}
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">Submitted by {document.owner}</p>
              </div>
              <button
                type="button"
                onClick={() => setDocument(null)}
                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close document"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {document.value.startsWith("/api/") && !document.value.startsWith("//") ? (
              document.value.toLowerCase().endsWith(".pdf") ? (
                <iframe
                  src={document.value}
                  sandbox="allow-same-origin"
                  className="mt-5 h-[65vh] w-full rounded-xl border border-slate-200 bg-white"
                  title={document.label}
                />
              ) : (
                <img
                  src={document.value}
                  alt={document.label}
                  className="mt-5 max-h-[65vh] w-full rounded-xl border border-slate-200 bg-slate-50 object-contain"
                />
              )
            ) : (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-5">
                <FileText className="h-8 w-8 text-slate-500" />
                <p className="mt-4 break-all text-sm font-medium text-slate-900">
                  {document.value}
                </p>
                <p className="mt-2 text-sm leading-6 text-slate-500">
                  This older request only stored the file name, so the original image is not
                  available. Please upload the document again from the Professional Verification
                  page.
                </p>
              </div>
            )}
            <Button
              className="mt-5 w-full rounded-lg"
              variant="outline"
              onClick={() => setDocument(null)}
            >
              Close document
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
