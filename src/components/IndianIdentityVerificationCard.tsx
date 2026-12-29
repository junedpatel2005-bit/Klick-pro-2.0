"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Fingerprint,
  IdCard,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  WifiOff,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { capitalizeWords } from "@/lib/utils";
import {
  useDigiLockerFlow,
  type AuthBridgeFeedback,
  type DigiLockerAadhaarResult,
} from "@/hooks/useDigiLockerFlow";

type ProviderLatest = {
  inquiryId: string;
  providerStatus: string;
  adminStatus: string;
  documentType?: string | null;
  maskedDocument?: string | null;
  registeredName?: string | null;
  rejectionReason?: string | null;
};

type PersonaStatusResponse = {
  providers?: {
    authBridge?: {
      enabled?: boolean;
      mode?: string;
      latest?: ProviderLatest | null;
    };
  };
};

export function DigiLockerWaitingDialog({
  open,
  starting,
  checking,
  isOffline,
  onCheckNow,
  onCancel,
}: {
  open: boolean;
  starting: boolean;
  checking: boolean;
  isOffline: boolean;
  onCheckNow: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="digilocker-wait-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl">
        <div
          className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
            isOffline ? "bg-amber-50 text-amber-600" : "bg-indigo-50 text-indigo-600"
          }`}
        >
          {isOffline ? (
            <WifiOff className="h-6 w-6" />
          ) : (
            <Loader2 className="h-6 w-6 animate-spin" />
          )}
        </div>
        <h2
          id="digilocker-wait-title"
          className="mt-4 font-display text-lg font-semibold text-slate-900"
        >
          {isOffline
            ? "No internet connection"
            : starting
              ? "Opening DigiLocker…"
              : "Verification in progress"}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {isOffline
            ? "Your internet appears offline. Stay on this page or reconnect — we'll automatically check your DigiLocker status as soon as you're back online."
            : starting
              ? "Please wait while we connect securely to AuthBridge DigiLocker."
              : "Complete Aadhaar OTP in the DigiLocker tab. Closing that tab or finishing verification will unlock this page automatically."}
        </p>
        {!starting && (
          <div className="mt-5 flex flex-col gap-2">
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              disabled={checking || isOffline}
              onClick={onCheckNow}
            >
              {checking ? "Checking status…" : isOffline ? "Waiting for internet…" : "Check status now"}
            </Button>
            <button
              type="button"
              onClick={onCancel}
              className="text-xs font-medium text-slate-500 transition-colors hover:text-slate-800"
            >
              Cancel waiting
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Reusable Indian Government ID (Aadhaar DigiLocker / PAN / Driving Licence)
 * verification card powered by AuthBridge TruthScreen.
 */
export function IndianIdentityVerificationCard({
  onVerifiedChange,
}: {
  onVerifiedChange?: (verified: boolean) => void;
}) {
  const [persona, setPersona] = useState<PersonaStatusResponse | null>(null);
  const [indianDocType, setIndianDocType] = useState<"PAN" | "AADHAAR" | "DL">("AADHAAR");
  const [kycConsent, setKycConsent] = useState(false);
  const [authBridgeFeedback, setAuthBridgeFeedback] = useState<AuthBridgeFeedback>(null);

  const [panNumber, setPanNumber] = useState("");
  const [verifyingPan, setVerifyingPan] = useState(false);
  const [panResult, setPanResult] = useState<{
    maskedPan?: string;
    registeredName?: string;
    status?: string;
    message?: string;
  } | null>(null);

  const [aadhaarNumber, setAadhaarNumber] = useState("");
  const [verifyingAadhaar, setVerifyingAadhaar] = useState(false);
  const [aadhaarResult, setAadhaarResult] = useState<DigiLockerAadhaarResult | null>(null);
  const [activeDigiLockerId, setActiveDigiLockerId] = useState<string | null>(null);

  const [dlNumber, setDlNumber] = useState("");
  const [dlDob, setDlDob] = useState("");
  const [verifyingDl, setVerifyingDl] = useState(false);
  const [dlResult, setDlResult] = useState<{
    maskedLicense?: string;
    registeredName?: string;
    status?: string;
    message?: string;
  } | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/verification/persona/status", { cache: "no-store" });
      if (!response.ok) return null;
      const data = (await response.json()) as PersonaStatusResponse | null;
      setPersona(data);
      const abLatest = data?.providers?.authBridge?.latest;
      if (abLatest?.documentType === "DIGILOCKER" || abLatest?.documentType === "AADHAAR") {
        if (abLatest.documentType === "DIGILOCKER") {
          setActiveDigiLockerId(abLatest.inquiryId);
        }
        if (abLatest.providerStatus === "approved") {
          setAadhaarResult({
            maskedAadhaar: abLatest.maskedDocument ?? undefined,
            registeredName: abLatest.registeredName ?? undefined,
            status: "approved",
            message: "Aadhaar verified via DigiLocker.",
          });
          onVerifiedChange?.(abLatest.adminStatus !== "REJECTED");
        }
      } else if (abLatest?.documentType === "PAN" && abLatest.providerStatus === "approved") {
        setPanResult({
          maskedPan: abLatest.maskedDocument ?? undefined,
          registeredName: abLatest.registeredName ?? undefined,
          status: "approved",
        });
        onVerifiedChange?.(abLatest.adminStatus !== "REJECTED");
      } else if (abLatest?.documentType === "DL" && abLatest.providerStatus === "approved") {
        setDlResult({
          maskedLicense: abLatest.maskedDocument ?? undefined,
          registeredName: abLatest.registeredName ?? undefined,
          status: "approved",
        });
        onVerifiedChange?.(abLatest.adminStatus !== "REJECTED");
      }
      return data;
    } catch {
      return null;
    }
  }, [onVerifiedChange]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const abLatest = persona?.providers?.authBridge?.latest;
  const isAadhaarVerified =
    aadhaarResult?.status === "approved" &&
    !(
      abLatest?.adminStatus === "REJECTED" &&
      (abLatest.documentType === "DIGILOCKER" || abLatest.documentType === "AADHAAR")
    );
  const isPanVerified =
    panResult?.status === "approved" &&
    !(abLatest?.adminStatus === "REJECTED" && abLatest.documentType === "PAN");
  const isDlVerified =
    dlResult?.status === "approved" &&
    !(abLatest?.adminStatus === "REJECTED" && abLatest.documentType === "DL");
  const isActiveDocVerified =
    indianDocType === "AADHAAR"
      ? isAadhaarVerified
      : indianDocType === "PAN"
        ? isPanVerified
        : isDlVerified;

  const isRejectedForActiveInquiry = Boolean(
    activeDigiLockerId &&
      abLatest?.inquiryId === activeDigiLockerId &&
      abLatest?.adminStatus === "REJECTED",
  );

  const {
    startingDigiLocker,
    checkingDigiLocker,
    waitingForDigiLocker,
    isOffline,
    startDigiLocker,
    checkDigiLockerStatus,
    cancelWaiting,
  } = useDigiLockerFlow({
    activeInquiryId: activeDigiLockerId,
    setActiveInquiryId: setActiveDigiLockerId,
    isAadhaarVerified,
    isRejectedForActiveInquiry,
    onResult: setAadhaarResult,
    onFeedback: setAuthBridgeFeedback,
    onStatusChanged: refreshStatus,
  });

  async function submitPan() {
    if (!panNumber.trim() || !kycConsent) return;
    setVerifyingPan(true);
    setAuthBridgeFeedback(null);
    try {
      const response = await fetch("/api/verification/indian/pan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ panNumber, consent: kycConsent }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "PAN verification failed.");
      setPanResult(data);
      if (data.status !== "approved") {
        setAuthBridgeFeedback({
          tone: data.status === "failed" ? "error" : "success",
          text: data.message ?? "PAN submitted successfully.",
        });
      }
      void refreshStatus();
    } catch (err) {
      setAuthBridgeFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "PAN verification failed.",
      });
    } finally {
      setVerifyingPan(false);
    }
  }

  async function submitDl() {
    if (!dlNumber.trim() || !dlDob.trim() || !kycConsent) return;
    setVerifyingDl(true);
    setAuthBridgeFeedback(null);
    try {
      const response = await fetch("/api/verification/indian/dl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dlNumber, dob: dlDob, consent: kycConsent }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Driving licence verification failed.");
      setDlResult(data);
      if (data.status !== "approved") {
        setAuthBridgeFeedback({
          tone: data.status === "failed" ? "error" : "success",
          text: data.message ?? "Driving licence submitted successfully.",
        });
      }
      void refreshStatus();
    } catch (err) {
      setAuthBridgeFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Driving licence verification failed.",
      });
    } finally {
      setVerifyingDl(false);
    }
  }

  async function submitAadhaarMock() {
    if (!aadhaarNumber.trim() || !kycConsent) return;
    setVerifyingAadhaar(true);
    setAuthBridgeFeedback(null);
    try {
      const response = await fetch("/api/verification/indian/aadhaar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aadhaarNumber, consent: kycConsent }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Aadhaar verification failed.");
      setAadhaarResult(data);
      if (data.status !== "approved") {
        setAuthBridgeFeedback({
          tone: data.status === "failed" ? "error" : "success",
          text: data.message ?? "Aadhaar submitted successfully.",
        });
      }
      void refreshStatus();
    } catch (err) {
      setAuthBridgeFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Aadhaar verification failed.",
      });
    } finally {
      setVerifyingAadhaar(false);
    }
  }

  return (
    <>
      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-xs ring-1 ring-black/[0.02] dark:ring-white/[0.04]">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 px-6 py-5">
          <div className="flex items-center gap-3.5">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                Government ID Verification
              </h2>
              <p className="text-xs text-muted-foreground">
                Secure instant KYC powered by AuthBridge TruthScreen
              </p>
            </div>
          </div>
          {isAadhaarVerified || isPanVerified || isDlVerified ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Identity Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
              Recommended for trust
            </span>
          )}
        </div>

        {/* Balanced 2-Column Body */}
        <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:gap-8">
          {/* Left: Document Selection & Form */}
          <div className="min-w-0 space-y-5">
            {/* Segmented Tabs */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border/70 bg-muted/60 p-1.5">
              {(
                [
                  { id: "AADHAAR", label: "Aadhaar", sub: "DigiLocker", Icon: Fingerprint },
                  { id: "PAN", label: "PAN Card", sub: "Instant", Icon: CreditCard },
                  { id: "DL", label: "Driving Licence", sub: "Instant", Icon: IdCard },
                ] as const
              ).map(({ id, label, sub, Icon }) => {
                const active = indianDocType === id;
                const docVerified =
                  id === "AADHAAR"
                    ? isAadhaarVerified
                    : id === "PAN"
                      ? isPanVerified
                      : isDlVerified;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setIndianDocType(id);
                      setAuthBridgeFeedback(null);
                    }}
                    className={`flex items-center justify-center gap-2 rounded-lg px-2.5 py-2.5 text-left transition ${
                      active
                        ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`}
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 text-xs font-semibold leading-none sm:text-[13px]">
                        <span className="truncate">{label}</span>
                        {docVerified && (
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
                        )}
                      </span>
                      <span className="mt-1 hidden text-[11px] leading-none text-muted-foreground sm:block">
                        {sub}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {isOffline && (
              <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
                <WifiOff className="h-4 w-4 shrink-0" />
                You are currently offline. Verification actions will resume when your internet
                reconnects.
              </div>
            )}

            {abLatest?.adminStatus === "REJECTED" && abLatest.rejectionReason && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                <p className="font-semibold">Previous submission rejected</p>
                <p className="mt-0.5 leading-relaxed">{abLatest.rejectionReason}</p>
              </div>
            )}

            {/* Verified Result Card */}
            {indianDocType === "AADHAAR" && isAadhaarVerified && aadhaarResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-emerald-900">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold">
                      Aadhaar Verified · {aadhaarResult.maskedAadhaar ?? "DigiLocker"}
                    </p>
                    {aadhaarResult.registeredName && (
                      <p className="text-xs text-emerald-800">
                        Registered Name: {capitalizeWords(aadhaarResult.registeredName)}
                      </p>
                    )}
                    {abLatest?.adminStatus === "PENDING" &&
                      (abLatest.documentType === "DIGILOCKER" ||
                        abLatest.documentType === "AADHAAR") && (
                        <p className="pt-1 text-xs font-medium text-amber-700">
                          Submitted — awaiting final admin review
                        </p>
                      )}
                  </div>
                </div>
              </div>
            )}

            {indianDocType === "PAN" && isPanVerified && panResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-emerald-900">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold">PAN Verified · {panResult.maskedPan}</p>
                    {panResult.registeredName && (
                      <p className="text-xs text-emerald-800">
                        Registered Name: {capitalizeWords(panResult.registeredName)}
                      </p>
                    )}
                    {abLatest?.documentType === "PAN" && abLatest.adminStatus === "PENDING" && (
                      <p className="pt-1 text-xs font-medium text-amber-700">
                        Submitted — awaiting final admin review
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {indianDocType === "DL" && isDlVerified && dlResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-emerald-900">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold">
                      Driving Licence Verified · {dlResult.maskedLicense}
                    </p>
                    {dlResult.registeredName && (
                      <p className="text-xs text-emerald-800">
                        Registered Name: {capitalizeWords(dlResult.registeredName)}
                      </p>
                    )}
                    {abLatest?.documentType === "DL" && abLatest.adminStatus === "PENDING" && (
                      <p className="pt-1 text-xs font-medium text-amber-700">
                        Submitted — awaiting final admin review
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {authBridgeFeedback && (
              <div
                role={authBridgeFeedback.tone === "error" ? "alert" : "status"}
                className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                  authBridgeFeedback.tone === "error"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : authBridgeFeedback.tone === "info"
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                {authBridgeFeedback.text}
              </div>
            )}

            {!isActiveDocVerified && (
              <div className="space-y-4">
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {indianDocType === "AADHAAR"
                    ? "Verify your eAadhaar securely through DigiLocker OTP. Only your masked ID number and verified name are stored."
                    : indianDocType === "PAN"
                      ? "Enter your 10-character PAN number for instant validation and name verification."
                      : "Enter your driving licence number and date of birth for instant government verification."}
                </p>

                {indianDocType === "AADHAAR" ? (
                  <div className="space-y-3">
                    {persona?.providers?.authBridge?.mode === "mock" && (
                      <div>
                        <label
                          htmlFor="client-mock-aadhaar"
                          className="mb-1.5 block text-xs font-medium text-foreground"
                        >
                          Mock Aadhaar Number
                        </label>
                        <Input
                          id="client-mock-aadhaar"
                          placeholder="12-digit test Aadhaar number"
                          value={aadhaarNumber}
                          maxLength={14}
                          onChange={(e) => setAadhaarNumber(e.target.value)}
                          className="h-11 rounded-xl"
                        />
                      </div>
                    )}
                  </div>
                ) : indianDocType === "PAN" ? (
                  <div>
                    <label
                      htmlFor="client-pan-number"
                      className="mb-1.5 block text-xs font-medium text-foreground"
                    >
                      PAN Number
                    </label>
                    <Input
                      id="client-pan-number"
                      placeholder="e.g. ABCDE1234F"
                      value={panNumber}
                      maxLength={10}
                      onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                      className="h-11 rounded-xl tracking-wide"
                    />
                  </div>
                ) : (
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="client-dl-number"
                        className="mb-1.5 block text-xs font-medium text-foreground"
                      >
                        Licence Number
                      </label>
                      <Input
                        id="client-dl-number"
                        placeholder="e.g. DL1420110012345"
                        value={dlNumber}
                        onChange={(e) => setDlNumber(e.target.value.toUpperCase())}
                        className="h-11 rounded-xl"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="client-dl-dob"
                        className="mb-1.5 block text-xs font-medium text-foreground"
                      >
                        Date of Birth
                      </label>
                      <Input
                        id="client-dl-dob"
                        placeholder="DD-MM-YYYY"
                        value={dlDob}
                        maxLength={10}
                        onChange={(e) => setDlDob(e.target.value)}
                        className="h-11 rounded-xl"
                      />
                    </div>
                  </div>
                )}

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground transition hover:border-border">
                  <input
                    type="checkbox"
                    checked={kycConsent}
                    onChange={(e) => setKycConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
                  />
                  <span>
                    I consent to verifying my identity through AuthBridge (TruthScreen). Only masked
                    ID details are stored on Klick-Pro.
                  </span>
                </label>

                {indianDocType === "AADHAAR" ? (
                  <div className="flex flex-wrap gap-2.5">
                    <Button
                      className="h-11 flex-1 rounded-xl px-5 font-semibold"
                      disabled={startingDigiLocker || !kycConsent || isOffline}
                      onClick={() => void startDigiLocker(kycConsent)}
                    >
                      {startingDigiLocker ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Opening DigiLocker…
                        </>
                      ) : (
                        <>
                          Verify via DigiLocker
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </>
                      )}
                    </Button>
                    {activeDigiLockerId && (
                      <Button
                        variant="outline"
                        className="h-11 rounded-xl px-4"
                        disabled={checkingDigiLocker || isOffline}
                        onClick={() => void checkDigiLockerStatus()}
                      >
                        <RefreshCw
                          className={`mr-2 h-4 w-4 ${checkingDigiLocker ? "animate-spin" : ""}`}
                        />
                        {checkingDigiLocker ? "Checking…" : "Check Status"}
                      </Button>
                    )}
                    {persona?.providers?.authBridge?.mode === "mock" && (
                      <Button
                        variant="outline"
                        className="h-11 w-full rounded-xl"
                        disabled={
                          verifyingAadhaar ||
                          !kycConsent ||
                          isOffline ||
                          aadhaarNumber.replace(/[\s-]+/g, "").length !== 12
                        }
                        onClick={() => void submitAadhaarMock()}
                      >
                        {verifyingAadhaar ? "Verifying…" : "Verify Aadhaar (Mock Test)"}
                      </Button>
                    )}
                  </div>
                ) : indianDocType === "PAN" ? (
                  <Button
                    className="h-11 w-full rounded-xl font-semibold sm:w-auto sm:px-7"
                    disabled={
                      verifyingPan || !kycConsent || isOffline || panNumber.trim().length !== 10
                    }
                    onClick={() => void submitPan()}
                  >
                    {verifyingPan ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Verifying PAN…
                      </>
                    ) : (
                      <>
                        Verify PAN Card
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                ) : (
                  <Button
                    className="h-11 w-full rounded-xl font-semibold sm:w-auto sm:px-7"
                    disabled={
                      verifyingDl ||
                      !kycConsent ||
                      isOffline ||
                      dlNumber.trim().length < 6 ||
                      !/^\d{2}-\d{2}-\d{4}$/.test(dlDob.trim())
                    }
                    onClick={() => void submitDl()}
                  >
                    {verifyingDl ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Verifying Licence…
                      </>
                    ) : (
                      <>
                        Verify Driving Licence
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Right: Trust & Privacy Summary Panel */}
          <aside className="flex flex-col justify-between rounded-2xl border border-border/70 bg-muted/35 p-5">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Why verify your identity?</h3>
              <ul className="mt-4 space-y-3.5 text-xs leading-relaxed text-muted-foreground">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    <Zap className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    <strong className="font-semibold text-foreground">Faster hiring & trust</strong>
                    <br />
                    Professionals respond quicker to verified client accounts.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-emerald-500/10 text-emerald-700">
                    <Lock className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    <strong className="font-semibold text-foreground">Masked & private</strong>
                    <br />
                    We never store full Aadhaar, PAN, or licence numbers.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    <strong className="font-semibold text-foreground">Verify once</strong>
                    <br />
                    One verified document earns your account verification status.
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-5 border-t border-border/70 pt-3.5 text-[11px] leading-relaxed text-muted-foreground">
              Verification usually completes within seconds. If DigiLocker opens in a new tab, this
              page updates automatically when you finish or close it.
            </div>
          </aside>
        </div>
      </section>

      <DigiLockerWaitingDialog
        open={startingDigiLocker || waitingForDigiLocker}
        starting={startingDigiLocker}
        checking={checkingDigiLocker}
        isOffline={isOffline}
        onCheckNow={() => void checkDigiLockerStatus()}
        onCancel={cancelWaiting}
      />
    </>
  );
}
