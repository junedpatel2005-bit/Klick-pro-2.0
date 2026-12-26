"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  Camera,
  CheckCircle2,
  FileBadge,
  FileText,
  Fingerprint,
  IdCard,
  Loader2,
  ShieldCheck,
  Upload,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppSkeleton } from "@/components/LoadingSkeleton";
import { capitalizeWords, formatReadableLabel } from "@/lib/utils";

type Verification = {
  status: string;
  governmentIdUrl: string | null;
  licenseUrl: string | null;
  certificationsJson: string | null;
  insuranceUrl: string | null;
  selfieUrl: string | null;
};
type Review = { documentKey: Field; status: "APPROVED" | "REJECTED" };
type Field = "governmentIdUrl" | "licenseUrl" | "certificationsJson" | "insuranceUrl" | "selfieUrl";
type PersonaState = {
  enabled: boolean;
  message?: string;
  providerStatus?: string;
  adminStatus?: string;
  inquiryId?: string;
  documentType?: string | null;
  maskedDocument?: string | null;
  registeredName?: string | null;
  nameMatchScore?: number | null;
  rejectionReason?: string | null;
  providers?: {
    persona?: {
      enabled: boolean;
      configured: boolean;
      latest?: {
        inquiryId: string;
        providerStatus: string;
        adminStatus: string;
      } | null;
    };
    authBridge?: {
      enabled: boolean;
      configured: boolean;
      mode?: string;
      latest?: {
        inquiryId: string;
        providerStatus: string;
        adminStatus: string;
        documentType?: string | null;
        maskedDocument?: string | null;
        registeredName?: string | null;
        nameMatchScore?: number | null;
        rejectionReason?: string | null;
      } | null;
    };
    springVerify?: {
      enabled: boolean;
      configured: boolean;
      latest?: {
        inquiryId: string;
        providerStatus: string;
        adminStatus: string;
      } | null;
    };
  };
};

const items: {
  field: Field;
  title: string;
  description: string;
  icon: typeof IdCard;
  required?: boolean;
}[] = [
  {
    field: "governmentIdUrl",
    title: "Government ID",
    description: "Passport, national ID, or driver’s licence.",
    icon: IdCard,
    required: true,
  },
  {
    field: "licenseUrl",
    title: "Trade licence",
    description: "Required for regulated professional services.",
    icon: FileBadge,
  },
  {
    field: "certificationsJson",
    title: "Certificates",
    description: "Add professional certificates to build trust.",
    icon: FileText,
  },
  {
    field: "insuranceUrl",
    title: "Insurance",
    description: "Recommended for in-home and on-site work.",
    icon: ShieldCheck,
  },
  {
    field: "selfieUrl",
    title: "Selfie verification",
    description: "Optional: helps speed up identity review.",
    icon: Camera,
  },
];

export default function Verification() {
  const [verification, setVerification] = useState<Verification | null>(null);
  const [values, setValues] = useState<Record<Field, string | null>>({
    governmentIdUrl: null,
    licenseUrl: null,
    certificationsJson: null,
    insuranceUrl: null,
    selfieUrl: null,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "error">("error");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [persona, setPersona] = useState<PersonaState | null>(null);
  const [startingPersona, setStartingPersona] = useState(false);
  useEffect(() => {
    void fetch("/api/v1/professional/verification", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: { verification: Verification | null; reviews?: Review[] }) => {
        setVerification(data.verification);
        setReviews(data.reviews ?? []);
        if (data.verification)
          setValues({
            governmentIdUrl: data.verification.governmentIdUrl,
            licenseUrl: data.verification.licenseUrl,
            certificationsJson: data.verification.certificationsJson,
            insuranceUrl: data.verification.insuranceUrl,
            selfieUrl: data.verification.selfieUrl,
          });
      })
      .catch(() => {
        setMessageTone("error");
        setMessage("Verification details could not be loaded.");
      })
      .finally(() => setLoading(false));
  }, []);
  const refreshPersonaStatus = useCallback(async () => {
    const response = await fetch("/api/verification/persona/status", { cache: "no-store" });
    if (!response.ok) return null;
    const data = (await response.json()) as PersonaState | null;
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
      }
    } else if (abLatest?.documentType === "PAN" && abLatest.providerStatus === "approved") {
      setPanResult({
        maskedPan: abLatest.maskedDocument ?? undefined,
        registeredName: abLatest.registeredName ?? undefined,
        status: "approved",
      });
    } else if (abLatest?.documentType === "DL" && abLatest.providerStatus === "approved") {
      setDlResult({
        maskedLicense: abLatest.maskedDocument ?? undefined,
        registeredName: abLatest.registeredName ?? undefined,
        status: "approved",
      });
    }
    return data;
  }, []);
  useEffect(() => {
    void refreshPersonaStatus();
  }, [refreshPersonaStatus]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const abFlag = params.get("authbridge");
    const inquiryId = params.get("inquiryId") || params.get("ts_trans_id") || "";
    if (!abFlag && !inquiryId) return;
    const query = inquiryId ? `?inquiryId=${encodeURIComponent(inquiryId)}` : "";
    void fetch(`/api/verification/indian/digilocker/status${query}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((data: { success?: boolean; maskedAadhaar?: string; registeredName?: string; status?: string; message?: string; error?: string }) => {
        if (data.success) {
          setAadhaarResult({
            maskedAadhaar: data.maskedAadhaar,
            registeredName: data.registeredName,
            status: data.status,
            message: data.message,
          });
          if (data.status !== "approved") {
            setAuthBridgeFeedback({
              tone: data.status === "failed" ? "error" : "info",
              text: data.message ?? "Waiting for DigiLocker verification.",
            });
          } else {
            setAuthBridgeFeedback(null);
          }
          void refreshPersonaStatus();
        } else if (data.error) {
          setAuthBridgeFeedback({ tone: "error", text: data.error });
        }
      })
      .catch(() => {});
  }, [refreshPersonaStatus]);
  const uploaded = useMemo(
    () => items.filter((item) => Boolean(values[item.field])).length,
    [values],
  );
  const completion = Math.round((uploaded / items.length) * 100);
  const autoStatuses = [
    persona?.providers?.persona?.latest?.adminStatus,
    persona?.providers?.authBridge?.latest?.adminStatus,
    persona?.providers?.springVerify?.latest?.adminStatus,
  ].filter((value): value is string => Boolean(value));
  const autoAdminStatus = autoStatuses.includes("APPROVED")
    ? "APPROVED"
    : autoStatuses.includes("PENDING")
      ? "PENDING"
      : autoStatuses.includes("REJECTED")
        ? "REJECTED"
        : (persona?.adminStatus ?? null);
  const status =
    verification?.status && verification.status !== "NOT_STARTED"
      ? verification.status
      : autoAdminStatus === "APPROVED"
        ? "APPROVED"
        : autoAdminStatus === "REJECTED"
          ? "REJECTED"
          : autoAdminStatus === "PENDING"
            ? "PENDING"
            : "NOT_STARTED";
  async function upload(field: Field, file: File) {
    setMessage("");
    const form = new FormData();
    form.append("file", file);
    const response = await fetch("/api/v1/professional/verification/upload", {
      method: "POST",
      body: form,
    });
    const data = (await response.json()) as { url?: string; name?: string; error?: string };
    if (!response.ok || !data.url) {
      setMessageTone("error");
      setMessage(data.error ?? "Unable to upload document.");
      return;
    }
    setValues((current) => ({ ...current, [field]: data.url! }));
    setMessageTone("success");
    setMessage(`${data.name ?? "Document"} uploaded. Submit for review when ready.`);
  }
  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/professional/verification", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = (await response.json()) as { verification?: Verification; error?: string };
      if (!response.ok) throw new Error(data.error);
      setVerification(data.verification ?? null);
      setMessageTone("success");
      setMessage("Documents submitted for verification review.");
    } catch (error) {
      setMessageTone("error");
      setMessage(error instanceof Error ? error.message : "Unable to submit verification.");
    } finally {
      setSaving(false);
    }
  }
  const [personaFeedback, setPersonaFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [authBridgeFeedback, setAuthBridgeFeedback] = useState<{
    tone: "success" | "info" | "error";
    text: string;
  } | null>(null);
  const [bgvFeedback, setBgvFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  async function startPersona() {
    setStartingPersona(true);
    setPersonaFeedback(null);
    try {
      const response = await fetch("/api/verification/persona/start", { method: "POST" });
      const data = (await response.json()) as PersonaState & { hostedUrl?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Unable to start verification.");
      setPersona(data);
      if (data.hostedUrl) window.location.assign(data.hostedUrl);
      else {
        setPersonaFeedback({
          tone: "error",
          text: data.message ?? "Persona flow is not currently available.",
        });
      }
    } catch (error) {
      setPersonaFeedback({
        tone: "error",
        text: error instanceof Error ? error.message : "Unable to start verification.",
      });
    } finally {
      setStartingPersona(false);
    }
  }

  const [panNumber, setPanNumber] = useState("");
  const [verifyingPan, setVerifyingPan] = useState(false);
  const [panResult, setPanResult] = useState<{
    maskedPan?: string;
    registeredName?: string;
    status?: string;
    message?: string;
  } | null>(null);

  const [startingBgv, setStartingBgv] = useState(false);
  const [bgvResult, setBgvResult] = useState<{
    checkId?: string;
    status?: string;
    message?: string;
  } | null>(null);

  const [indianDocType, setIndianDocType] = useState<"PAN" | "AADHAAR" | "DL">("AADHAAR");
  const [kycConsent, setKycConsent] = useState(false);
  const [startingDigiLocker, setStartingDigiLocker] = useState(false);
  const [checkingDigiLocker, setCheckingDigiLocker] = useState(false);
  const [activeDigiLockerId, setActiveDigiLockerId] = useState<string | null>(null);
  const [waitingForDigiLocker, setWaitingForDigiLocker] = useState(false);
  const digiLockerPollInFlightRef = useRef(false);
  const [dlNumber, setDlNumber] = useState("");
  const [dlDob, setDlDob] = useState("");
  const [verifyingDl, setVerifyingDl] = useState(false);
  const [dlResult, setDlResult] = useState<{
    maskedLicense?: string;
    registeredName?: string;
    status?: string;
    message?: string;
  } | null>(null);
  const [aadhaarNumber, setAadhaarNumber] = useState("");
  const [verifyingAadhaar, setVerifyingAadhaar] = useState(false);
  const [aadhaarResult, setAadhaarResult] = useState<{
    maskedAadhaar?: string;
    registeredName?: string;
    status?: string;
    message?: string;
  } | null>(null);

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
      } else {
        setAuthBridgeFeedback(null);
      }
      void refreshPersonaStatus();
    } catch (err) {
      setAuthBridgeFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "PAN verification failed.",
      });
    } finally {
      setVerifyingPan(false);
    }
  }

  async function checkDigiLockerStatus(inquiryIdOverride?: string) {
    const id = inquiryIdOverride ?? activeDigiLockerId ?? undefined;
    setCheckingDigiLocker(true);
    setAuthBridgeFeedback(null);
    try {
      const query = id ? `?inquiryId=${encodeURIComponent(id)}` : "";
      const response = await fetch(`/api/verification/indian/digilocker/status${query}`, {
        cache: "no-store",
      });
      const data = (await response.json()) as {
        success?: boolean;
        inquiryId?: string;
        maskedAadhaar?: string;
        registeredName?: string;
        status?: string;
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to check DigiLocker status.");
      }
      if (data.inquiryId) setActiveDigiLockerId(data.inquiryId);
      setAadhaarResult({
        maskedAadhaar: data.maskedAadhaar,
        registeredName: data.registeredName,
        status: data.status,
        message: data.message,
      });
      if (data.status !== "approved") {
        if (data.status === "failed") setWaitingForDigiLocker(false);
        setAuthBridgeFeedback({
          tone: data.status === "failed" ? "error" : "info",
          text: data.message ?? "Waiting for DigiLocker verification.",
        });
      } else {
        setWaitingForDigiLocker(false);
        setAuthBridgeFeedback(null);
      }
      void refreshPersonaStatus();
    } catch (err) {
      setAuthBridgeFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to check DigiLocker status.",
      });
    } finally {
      setCheckingDigiLocker(false);
    }
  }

  async function startDigiLocker() {
    if (!kycConsent) return;
    setStartingDigiLocker(true);
    setAuthBridgeFeedback(null);
    // Open the tab synchronously inside the click gesture (without "noopener",
    // which forces window.open to return null per HTML spec and caused double-open).
    const popup = window.open("", "_blank");
    if (popup && popup.document) {
      popup.document.title = "Opening DigiLocker…";
      popup.document.body.innerHTML =
        '<p style="font-family:system-ui,sans-serif;padding:2rem;color:#334155;">Redirecting to DigiLocker…</p>';
    }
    try {
      const response = await fetch("/api/verification/indian/digilocker/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: kycConsent }),
      });
      const data = (await response.json()) as {
        redirectionUrl?: string;
        inquiryId?: string;
        error?: string;
      };
      if (!response.ok || !data.redirectionUrl) {
        throw new Error(data.error ?? "Unable to start DigiLocker verification.");
      }
      if (data.inquiryId) setActiveDigiLockerId(data.inquiryId);
      void refreshPersonaStatus();
      if (popup && !popup.closed) {
        popup.location.replace(data.redirectionUrl);
        try {
          popup.opener = null;
        } catch {
          // Cross-origin access may be blocked after navigation starts.
        }
        setWaitingForDigiLocker(true);
        setAuthBridgeFeedback({
          tone: "info",
          text: "DigiLocker opened in a new tab. Once you finish, this page updates automatically.",
        });
        return;
      }
      window.location.assign(data.redirectionUrl);
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setAuthBridgeFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to start DigiLocker verification.",
      });
    } finally {
      setStartingDigiLocker(false);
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
      } else {
        setAuthBridgeFeedback(null);
      }
      void refreshPersonaStatus();
    } catch (err) {
      setAuthBridgeFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Driving licence verification failed.",
      });
    } finally {
      setVerifyingDl(false);
    }
  }

  async function submitAadhaar() {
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
      } else {
        setAuthBridgeFeedback(null);
      }
      void refreshPersonaStatus();
    } catch (err) {
      setAuthBridgeFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Aadhaar verification failed.",
      });
    } finally {
      setVerifyingAadhaar(false);
    }
  }

  async function startBgv() {
    setStartingBgv(true);
    setBgvFeedback(null);
    try {
      const response = await fetch("/api/verification/springverify/start", {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to start background check.");
      setBgvResult(data);
      setBgvFeedback({
        tone: "success",
        text: data.message ?? "SpringVerify background check initiated.",
      });
      void refreshPersonaStatus();
    } catch (err) {
      setBgvFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to initiate background check.",
      });
    } finally {
      setStartingBgv(false);
    }
  }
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

  const pollDigiLockerSilently = useCallback(
    async (inquiryId: string) => {
      if (digiLockerPollInFlightRef.current) return;
      digiLockerPollInFlightRef.current = true;
      try {
        const response = await fetch(
          `/api/verification/indian/digilocker/status?inquiryId=${encodeURIComponent(inquiryId)}`,
          { cache: "no-store" },
        );
        if (!response.ok) return;
        const data = (await response.json()) as {
          inquiryId?: string;
          maskedAadhaar?: string;
          registeredName?: string;
          status?: string;
          message?: string;
        };
        if (data.status === "approved") {
          setAadhaarResult({
            maskedAadhaar: data.maskedAadhaar,
            registeredName: data.registeredName,
            status: "approved",
            message: data.message,
          });
          setWaitingForDigiLocker(false);
          setAuthBridgeFeedback(null);
          void refreshPersonaStatus();
        } else if (data.status === "failed") {
          setAadhaarResult({
            maskedAadhaar: data.maskedAadhaar,
            registeredName: data.registeredName,
            status: "failed",
            message: data.message,
          });
          setWaitingForDigiLocker(false);
          setAuthBridgeFeedback({
            tone: "error",
            text: data.message ?? "Verification wasn't completed. Please try again.",
          });
          void refreshPersonaStatus();
        }
      } catch {
        // Keep silent during background polling; user can still click manual check.
      } finally {
        digiLockerPollInFlightRef.current = false;
      }
    },
    [refreshPersonaStatus],
  );

  useEffect(() => {
    if (!activeDigiLockerId || isAadhaarVerified) return;
    if (abLatest?.inquiryId === activeDigiLockerId && abLatest?.adminStatus === "REJECTED") {
      return;
    }

    const checkIfVisible = () => {
      if (document.visibilityState === "visible") {
        void pollDigiLockerSilently(activeDigiLockerId);
      }
    };

    window.addEventListener("focus", checkIfVisible);
    document.addEventListener("visibilitychange", checkIfVisible);

    let intervalId: number | undefined;
    if (waitingForDigiLocker) {
      let attempts = 0;
      const MAX_ATTEMPTS = 38; // ~2.5 minutes at 4s intervals
      intervalId = window.setInterval(() => {
        if (document.visibilityState !== "visible") return;
        attempts += 1;
        if (attempts > MAX_ATTEMPTS) {
          if (intervalId !== undefined) window.clearInterval(intervalId);
          setWaitingForDigiLocker(false);
          return;
        }
        void pollDigiLockerSilently(activeDigiLockerId);
      }, 4000);
    }

    return () => {
      window.removeEventListener("focus", checkIfVisible);
      document.removeEventListener("visibilitychange", checkIfVisible);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [
    activeDigiLockerId,
    isAadhaarVerified,
    waitingForDigiLocker,
    abLatest?.inquiryId,
    abLatest?.adminStatus,
    pollDigiLockerSilently,
  ]);

  return (
    <div className="space-y-7">
      <section className="relative overflow-hidden rounded-3xl bg-[linear-gradient(120deg,var(--color-ink),var(--color-primary))] px-6 py-7 text-white shadow-card sm:px-8">
        <div className="absolute -right-8 -top-20 h-60 w-60 rounded-full bg-cta/25 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/65">
              Professional verification
            </p>
            <h1 className="mt-3 font-display text-3xl font-bold">
              Build trust before the first job.
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">
              Submit your documents securely. Our team reviews your details and adds your verified
              badge when approved.
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 px-5 py-4 backdrop-blur">
            <p className="text-xs font-semibold uppercase tracking-wide text-white/65">
              Verification status
            </p>
            <p className="mt-1 text-lg font-bold">{formatReadableLabel(status)}</p>
          </div>
        </div>
      </section>
      {loading ? (
        <AppSkeleton>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="h-52 rounded-2xl bg-muted" />
            <div className="h-52 rounded-2xl bg-muted" />
          </div>
        </AppSkeleton>
      ) : (
        <>
          <section className="space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                Automated Identity & Background Verification
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Verify your identity instantly with Persona, verify your Aadhaar, PAN, or Driving
                Licence with AuthBridge, or run a comprehensive background check with SpringVerify.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {/* Card 1: Persona */}
              <div className="rounded-2xl border border-border bg-card p-5 shadow-soft flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🌐</span>
                    <div>
                      <h3 className="font-semibold leading-tight">Photo ID & Selfie</h3>
                      <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                        Powered by Persona
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                    Global passport, national ID, or driver’s license scan with 3D facial
                    biometrics.
                  </p>
                  {persona?.providers?.persona?.latest?.providerStatus && (
                    <span className="mt-3 inline-block rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                      Status: {formatReadableLabel(persona.providers.persona.latest.providerStatus)}
                    </span>
                  )}
                </div>
                <div className="mt-4 space-y-2">
                  {personaFeedback && (
                    <div
                      role={personaFeedback.tone === "error" ? "alert" : "status"}
                      className={`rounded-lg border px-2.5 py-2 text-xs leading-snug ${
                        personaFeedback.tone === "error"
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {personaFeedback.text}
                    </div>
                  )}
                  <Button
                    size="sm"
                    className="w-full"
                    disabled={startingPersona}
                    onClick={() => void startPersona()}
                  >
                    {startingPersona ? "Starting…" : "Start Photo ID"}
                  </Button>
                </div>
              </div>

              {/* Card 2: Government ID (PAN / Aadhaar) */}
              <div className="rounded-2xl border border-border bg-card p-5 shadow-soft flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">🇮🇳</span>
                      <div>
                        <h3 className="font-semibold leading-tight">Government ID</h3>
                        <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                          Powered by AuthBridge
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Toggle between PAN, Aadhaar DigiLocker, and Driving Licence */}
                  <div className="mt-3 flex rounded-lg bg-muted p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        setIndianDocType("PAN");
                        setAuthBridgeFeedback(null);
                      }}
                      className={`flex-1 rounded-md py-1 transition ${
                        indianDocType === "PAN"
                          ? "bg-white text-slate-900 shadow-2xs font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      PAN
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIndianDocType("AADHAAR");
                        setAuthBridgeFeedback(null);
                      }}
                      className={`flex-1 rounded-md py-1 transition ${
                        indianDocType === "AADHAAR"
                          ? "bg-white text-slate-900 shadow-2xs font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Aadhaar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIndianDocType("DL");
                        setAuthBridgeFeedback(null);
                      }}
                      className={`flex-1 rounded-md py-1 transition ${
                        indianDocType === "DL"
                          ? "bg-white text-slate-900 shadow-2xs font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      DL
                    </button>
                  </div>

                  <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                    {indianDocType === "PAN"
                      ? "Instant PAN card validation & name match via AuthBridge TruthScreen."
                      : indianDocType === "AADHAAR"
                        ? "Verified eAadhaar via DigiLocker with masked identity safeguard."
                        : "Instant Driving Licence verification via AuthBridge TruthScreen."}
                  </p>

                  {persona?.providers?.authBridge?.latest?.adminStatus === "REJECTED" &&
                    persona.providers.authBridge.latest.rejectionReason && (
                      <div className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-800 border border-rose-200">
                        <p className="font-bold">Last review rejected:</p>
                        <p className="mt-0.5 text-[11px]">
                          {persona.providers.authBridge.latest.rejectionReason}
                        </p>
                      </div>
                    )}

                  {/* PAN Verification Result */}
                  {indianDocType === "PAN" && panResult && panResult.status === "approved" && (
                    <div className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800 border border-emerald-200">
                      <p className="font-bold flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Verified: {panResult.maskedPan}
                      </p>
                      {panResult.registeredName && (
                        <p className="text-[11px] text-emerald-700 mt-0.5">
                          Name: {capitalizeWords(panResult.registeredName)}
                        </p>
                      )}
                      {persona?.providers?.authBridge?.latest?.documentType === "PAN" &&
                        persona.providers.authBridge.latest.adminStatus === "PENDING" && (
                          <p className="text-[11px] text-amber-700 mt-0.5 font-medium">
                            Awaiting admin review
                          </p>
                        )}
                    </div>
                  )}

                  {/* Aadhaar Verification Result */}
                  {indianDocType === "AADHAAR" && aadhaarResult && aadhaarResult.status === "approved" && (
                    <div className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800 border border-emerald-200">
                      <p className="font-bold flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Verified: {aadhaarResult.maskedAadhaar ?? "DigiLocker"}
                      </p>
                      {aadhaarResult.registeredName && (
                        <p className="text-[11px] text-emerald-700 mt-0.5">
                          Name: {capitalizeWords(aadhaarResult.registeredName)}
                        </p>
                      )}
                      {persona?.providers?.authBridge?.latest?.adminStatus === "PENDING" &&
                        (persona.providers.authBridge.latest.documentType === "DIGILOCKER" ||
                          persona.providers.authBridge.latest.documentType === "AADHAAR") && (
                          <p className="text-[11px] text-amber-700 mt-0.5 font-medium">
                            Awaiting admin review
                          </p>
                        )}
                    </div>
                  )}

                  {/* DL Verification Result */}
                  {indianDocType === "DL" && dlResult && dlResult.status === "approved" && (
                    <div className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800 border border-emerald-200">
                      <p className="font-bold flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Verified: {dlResult.maskedLicense}
                      </p>
                      {dlResult.registeredName && (
                        <p className="text-[11px] text-emerald-700 mt-0.5">
                          Name: {capitalizeWords(dlResult.registeredName)}
                        </p>
                      )}
                      {persona?.providers?.authBridge?.latest?.documentType === "DL" &&
                        persona.providers.authBridge.latest.adminStatus === "PENDING" && (
                          <p className="text-[11px] text-amber-700 mt-0.5 font-medium">
                            Awaiting admin review
                          </p>
                        )}
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-2">
                  {authBridgeFeedback && (
                    <div
                      role={authBridgeFeedback.tone === "error" ? "alert" : "status"}
                      className={`rounded-lg border px-2.5 py-2 text-xs leading-snug ${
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
                    <>
                      <label className="flex items-start gap-2 text-[11px] text-muted-foreground leading-snug cursor-pointer">
                        <input
                          type="checkbox"
                          checked={kycConsent}
                          onChange={(e) => setKycConsent(e.target.checked)}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300"
                        />
                        <span>
                          I consent to verifying my identity via AuthBridge (TruthScreen). Only
                          masked ID details are stored.
                        </span>
                      </label>
                      {indianDocType === "PAN" ? (
                        <>
                          <Input
                            placeholder="Enter PAN (e.g. ABCDE1234F)"
                            value={panNumber}
                            maxLength={10}
                            onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                            className="text-xs font-mono uppercase"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                            disabled={verifyingPan || !kycConsent || panNumber.trim().length !== 10}
                            onClick={() => void submitPan()}
                          >
                            {verifyingPan ? "Verifying PAN…" : "Verify PAN"}
                          </Button>
                        </>
                      ) : indianDocType === "AADHAAR" ? (
                        <div className="space-y-2">
                          <Button
                            size="sm"
                            className="w-full bg-indigo-600 text-white hover:bg-indigo-700"
                            disabled={startingDigiLocker || !kycConsent}
                            onClick={() => void startDigiLocker()}
                          >
                            {startingDigiLocker ? "Opening DigiLocker…" : "Verify via DigiLocker"}
                          </Button>
                          {activeDigiLockerId && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                              disabled={checkingDigiLocker}
                              onClick={() => void checkDigiLockerStatus()}
                            >
                              {checkingDigiLocker ? "Checking status…" : "Check DigiLocker Status"}
                            </Button>
                          )}
                          {persona?.providers?.authBridge?.mode === "mock" && (
                            <>
                              <Input
                                placeholder="Mock Aadhaar (12 digits)"
                                value={aadhaarNumber}
                                maxLength={14}
                                onChange={(e) => setAadhaarNumber(e.target.value)}
                                className="text-xs font-mono"
                              />
                              <Button
                                size="sm"
                                variant="outline"
                                className="w-full border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                                disabled={
                                  verifyingAadhaar ||
                                  !kycConsent ||
                                  aadhaarNumber.replace(/[\s-]+/g, "").length !== 12
                                }
                                onClick={() => void submitAadhaar()}
                              >
                                {verifyingAadhaar ? "Verifying…" : "Verify Aadhaar (Mock)"}
                              </Button>
                            </>
                          )}
                        </div>
                      ) : (
                        <>
                          <Input
                            placeholder="Licence No (e.g. DL1420110012345)"
                            value={dlNumber}
                            onChange={(e) => setDlNumber(e.target.value.toUpperCase())}
                            className="text-xs font-mono uppercase"
                          />
                          <Input
                            placeholder="DOB (DD-MM-YYYY)"
                            value={dlDob}
                            maxLength={10}
                            onChange={(e) => setDlDob(e.target.value)}
                            className="text-xs font-mono"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                            disabled={
                              verifyingDl ||
                              !kycConsent ||
                              dlNumber.trim().length < 6 ||
                              !/^\d{2}-\d{2}-\d{4}$/.test(dlDob.trim())
                            }
                            onClick={() => void submitDl()}
                          >
                            {verifyingDl ? "Verifying DL…" : "Verify Driving Licence"}
                          </Button>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Card 3: SpringVerify */}
              <div className="rounded-2xl border border-border bg-card p-5 shadow-soft flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🔍</span>
                    <div>
                      <h3 className="font-semibold leading-tight">Background & Police Check</h3>
                      <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                        Powered by SpringVerify
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                    Court record verification, criminal background check, and police registry scan.
                  </p>
                  {(persona?.providers?.springVerify?.latest?.providerStatus || bgvResult) && (
                    <span className="mt-3 inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 border border-indigo-200">
                      Status:{" "}
                      {formatReadableLabel(
                        persona?.providers?.springVerify?.latest?.providerStatus ??
                          bgvResult?.status ??
                          "pending",
                      )}
                    </span>
                  )}
                </div>
                <div className="mt-4 space-y-2">
                  {bgvFeedback && (
                    <div
                      role={bgvFeedback.tone === "error" ? "alert" : "status"}
                      className={`rounded-lg border px-2.5 py-2 text-xs leading-snug ${
                        bgvFeedback.tone === "error"
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {bgvFeedback.text}
                    </div>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full border-slate-300 text-slate-700 hover:bg-slate-50"
                    disabled={startingBgv}
                    onClick={() => void startBgv()}
                  >
                    {startingBgv ? "Initiating BGV…" : "Initiate BGV Check"}
                  </Button>
                </div>
              </div>
            </div>
          </section>
          <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-bold tracking-tight text-foreground">Verification progress</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {uploaded} of {items.length} verification items added. Government ID is required.
                </p>
              </div>
              <span className="text-2xl font-bold text-primary">{completion}%</span>
            </div>
            <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,var(--color-primary),var(--color-cta))] transition-all"
                style={{ width: `${completion}%` }}
              />
            </div>
          </section>
          <section className="grid gap-4 md:grid-cols-2">
            {items.map((item) => {
              const value = values[item.field];
              const Icon = item.icon;
              const review = reviews.find((entry) => entry.documentKey === item.field);
              return (
                <article
                  key={item.field}
                  className="rounded-2xl border border-border bg-card p-5 shadow-soft"
                >
                  <div className="flex items-start gap-4">
                    <div className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold tracking-tight text-foreground">{item.title}</h2>
                        {item.required && (
                          <span className="rounded-full bg-cta/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cta">
                            Required
                          </span>
                        )}
                        {review && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${review.status === "APPROVED" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}
                          >
                            {review.status}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`mt-5 rounded-xl border p-3 text-sm ${value ? "border-success/25 bg-success/5" : "border-dashed border-border bg-muted/30"}`}
                  >
                    {value ? (
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex min-w-0 items-center gap-2 truncate text-success">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          Document uploaded
                        </span>
                        <label className="cursor-pointer text-xs font-semibold text-primary hover:underline">
                          Replace
                          <input
                            className="sr-only"
                            type="file"
                            accept="image/*,.pdf"
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              if (file) void upload(item.field, file);
                            }}
                          />
                        </label>
                      </div>
                    ) : (
                      <label className="flex cursor-pointer items-center justify-center gap-2 py-2 text-muted-foreground hover:text-primary">
                        <Upload className="h-4 w-4" />
                        Choose document
                        <input
                          className="sr-only"
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void upload(item.field, file);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
          <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-soft sm:flex-row sm:items-center sm:justify-between">
            <div>
              {message ? (
                <p
                  className={
                    messageTone === "success"
                      ? "text-sm text-success"
                      : "text-sm text-destructive"
                  }
                >
                  {message}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  You can add or replace documents before submitting for review.
                </p>
              )}
            </div>
            <Button disabled={saving || !values.governmentIdUrl} onClick={() => void save()}>
              {saving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Submitting
                </>
              ) : (
                <>
                  <BadgeCheck className="mr-2 h-4 w-4" />
                  Submit for review
                </>
              )}
            </Button>
          </section>
        </>
      )}
      {(startingDigiLocker || waitingForDigiLocker) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="digilocker-wait-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <h2
              id="digilocker-wait-title"
              className="mt-4 font-display text-lg font-semibold text-slate-900"
            >
              {startingDigiLocker
                ? "Opening DigiLocker…"
                : "Verification in progress"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {startingDigiLocker
                ? "Please wait while we connect securely to AuthBridge DigiLocker."
                : "Complete Aadhaar OTP in the DigiLocker tab. This page will unlock and update automatically once finished."}
            </p>
            {waitingForDigiLocker && !startingDigiLocker && (
              <div className="mt-5 flex flex-col gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={checkingDigiLocker}
                  onClick={() => void checkDigiLockerStatus()}
                >
                  {checkingDigiLocker ? "Checking status…" : "Check status now"}
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setWaitingForDigiLocker(false);
                    setAuthBridgeFeedback({
                      tone: "info",
                      text: "Stopped auto-checking. You can click 'Check DigiLocker Status' anytime once you finish.",
                    });
                  }}
                  className="text-xs font-medium text-slate-500 transition-colors hover:text-slate-800"
                >
                  Cancel waiting
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
