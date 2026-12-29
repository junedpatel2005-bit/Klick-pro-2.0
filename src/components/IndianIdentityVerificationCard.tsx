"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, WifiOff } from "lucide-react";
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
      <div className="rounded-2xl border border-border bg-card p-6 shadow-xs ring-1 ring-black/[0.02] dark:ring-white/[0.04]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-2xl" aria-hidden="true">
              🇮🇳
            </span>
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                Government ID Verification
              </h2>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Powered by AuthBridge TruthScreen
              </p>
            </div>
          </div>
          {(isAadhaarVerified || isPanVerified || isDlVerified) && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Identity Verified
            </span>
          )}
        </div>

        {/* Toggle between Aadhaar DigiLocker, PAN, and Driving Licence */}
        <div className="mt-4 flex max-w-md rounded-lg bg-muted p-1 text-xs font-semibold">
          {(["AADHAAR", "PAN", "DL"] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => {
                setIndianDocType(type);
                setAuthBridgeFeedback(null);
              }}
              className={`flex-1 rounded-md py-1.5 transition ${
                indianDocType === type
                  ? "bg-white text-slate-900 shadow-2xs font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {type === "AADHAAR" ? "Aadhaar" : type}
            </button>
          ))}
        </div>

        <p className="mt-3 text-sm text-muted-foreground">
          {indianDocType === "AADHAAR"
            ? "Verify your eAadhaar securely via DigiLocker. Only masked ID details are stored."
            : indianDocType === "PAN"
              ? "Instant PAN card validation & name match via AuthBridge TruthScreen."
              : "Instant Driving Licence verification via AuthBridge TruthScreen."}
        </p>

        {isOffline && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            <WifiOff className="h-4 w-4 shrink-0" />
            You are currently offline. Verification actions will resume when your internet reconnects.
          </div>
        )}

        {abLatest?.adminStatus === "REJECTED" && abLatest.rejectionReason && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <p className="font-bold">Last review rejected:</p>
            <p className="mt-0.5">{abLatest.rejectionReason}</p>
          </div>
        )}

        {/* Verification Result Badges */}
        {indianDocType === "AADHAAR" && aadhaarResult?.status === "approved" && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
            <p className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Verified: {aadhaarResult.maskedAadhaar ?? "DigiLocker"}
            </p>
            {aadhaarResult.registeredName && (
              <p className="mt-0.5 text-xs text-emerald-700">
                Name: {capitalizeWords(aadhaarResult.registeredName)}
              </p>
            )}
            {abLatest?.adminStatus === "PENDING" &&
              (abLatest.documentType === "DIGILOCKER" || abLatest.documentType === "AADHAAR") && (
                <p className="mt-1 text-xs font-medium text-amber-700">Awaiting admin review</p>
              )}
          </div>
        )}

        {indianDocType === "PAN" && panResult?.status === "approved" && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
            <p className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Verified: {panResult.maskedPan}
            </p>
            {panResult.registeredName && (
              <p className="mt-0.5 text-xs text-emerald-700">
                Name: {capitalizeWords(panResult.registeredName)}
              </p>
            )}
            {abLatest?.documentType === "PAN" && abLatest.adminStatus === "PENDING" && (
              <p className="mt-1 text-xs font-medium text-amber-700">Awaiting admin review</p>
            )}
          </div>
        )}

        {indianDocType === "DL" && dlResult?.status === "approved" && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
            <p className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Verified: {dlResult.maskedLicense}
            </p>
            {dlResult.registeredName && (
              <p className="mt-0.5 text-xs text-emerald-700">
                Name: {capitalizeWords(dlResult.registeredName)}
              </p>
            )}
            {abLatest?.documentType === "DL" && abLatest.adminStatus === "PENDING" && (
              <p className="mt-1 text-xs font-medium text-amber-700">Awaiting admin review</p>
            )}
          </div>
        )}

        {authBridgeFeedback && (
          <div
            role={authBridgeFeedback.tone === "error" ? "alert" : "status"}
            className={`mt-4 rounded-xl border px-3 py-2.5 text-xs leading-relaxed ${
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
          <div className="mt-4 max-w-md space-y-3">
            <label className="flex cursor-pointer items-start gap-2 text-xs leading-snug text-muted-foreground">
              <input
                type="checkbox"
                checked={kycConsent}
                onChange={(e) => setKycConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
              <span>
                I consent to verifying my identity via AuthBridge (TruthScreen). Only masked ID
                details are stored.
              </span>
            </label>

            {indianDocType === "AADHAAR" ? (
              <div className="space-y-2">
                <Button
                  size="sm"
                  className="w-full bg-indigo-600 text-white hover:bg-indigo-700"
                  disabled={startingDigiLocker || !kycConsent || isOffline}
                  onClick={() => void startDigiLocker(kycConsent)}
                >
                  {startingDigiLocker ? "Opening DigiLocker…" : "Verify via DigiLocker"}
                </Button>
                {activeDigiLockerId && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                    disabled={checkingDigiLocker || isOffline}
                    onClick={() => void checkDigiLockerStatus()}
                  >
                    {checkingDigiLocker ? "Checking status…" : "Check DigiLocker Status"}
                  </Button>
                )}
                {persona?.providers?.authBridge?.mode === "mock" && (
                  <div className="space-y-2 pt-2">
                    <Input
                      placeholder="Mock Aadhaar (12 digits)"
                      value={aadhaarNumber}
                      maxLength={14}
                      onChange={(e) => setAadhaarNumber(e.target.value)}
                      className="font-mono text-xs"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                      disabled={
                        verifyingAadhaar ||
                        !kycConsent ||
                        isOffline ||
                        aadhaarNumber.replace(/[\s-]+/g, "").length !== 12
                      }
                      onClick={() => void submitAadhaarMock()}
                    >
                      {verifyingAadhaar ? "Verifying…" : "Verify Aadhaar (Mock)"}
                    </Button>
                  </div>
                )}
              </div>
            ) : indianDocType === "PAN" ? (
              <div className="space-y-2">
                <Input
                  placeholder="Enter PAN (e.g. ABCDE1234F)"
                  value={panNumber}
                  maxLength={10}
                  onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                  className="font-mono text-xs uppercase"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                  disabled={verifyingPan || !kycConsent || isOffline || panNumber.trim().length !== 10}
                  onClick={() => void submitPan()}
                >
                  {verifyingPan ? "Verifying PAN…" : "Verify PAN"}
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <Input
                  placeholder="Licence No (e.g. DL1420110012345)"
                  value={dlNumber}
                  onChange={(e) => setDlNumber(e.target.value.toUpperCase())}
                  className="font-mono text-xs uppercase"
                />
                <Input
                  placeholder="DOB (DD-MM-YYYY)"
                  value={dlDob}
                  maxLength={10}
                  onChange={(e) => setDlDob(e.target.value)}
                  className="font-mono text-xs"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                  disabled={
                    verifyingDl ||
                    !kycConsent ||
                    isOffline ||
                    dlNumber.trim().length < 6 ||
                    !/^\d{2}-\d{2}-\d{4}$/.test(dlDob.trim())
                  }
                  onClick={() => void submitDl()}
                >
                  {verifyingDl ? "Verifying DL…" : "Verify Driving Licence"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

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
