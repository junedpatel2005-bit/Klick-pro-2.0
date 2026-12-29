"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type DigiLockerAadhaarResult = {
  maskedAadhaar?: string;
  registeredName?: string;
  status?: string;
  message?: string;
};

export type AuthBridgeFeedback = {
  tone: "error" | "success" | "info";
  text: string;
} | null;

type UseDigiLockerFlowOptions = {
  activeInquiryId: string | null;
  setActiveInquiryId: (id: string | null) => void;
  isAadhaarVerified: boolean;
  isRejectedForActiveInquiry: boolean;
  onResult: (result: DigiLockerAadhaarResult) => void;
  onFeedback: (feedback: AuthBridgeFeedback) => void;
  onStatusChanged: () => void | Promise<unknown>;
};

const POLL_INTERVAL_MS = 4000;
const POPUP_CLOSE_CHECK_MS = 1000;
const MAX_POLL_ATTEMPTS = 38; // ~2.5 minutes

export function useDigiLockerFlow({
  activeInquiryId,
  setActiveInquiryId,
  isAadhaarVerified,
  isRejectedForActiveInquiry,
  onResult,
  onFeedback,
  onStatusChanged,
}: UseDigiLockerFlowOptions) {
  const [startingDigiLocker, setStartingDigiLocker] = useState(false);
  const [checkingDigiLocker, setCheckingDigiLocker] = useState(false);
  const [waitingForDigiLocker, setWaitingForDigiLocker] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [popupClosedNotice, setPopupClosedNotice] = useState(false);

  const pollInFlightRef = useRef(false);
  const popupRef = useRef<Window | null>(null);
  const activeInquiryRef = useRef<string | null>(activeInquiryId);
  activeInquiryRef.current = activeInquiryId;

  const isOfflineRef = useRef(isOffline);
  isOfflineRef.current = isOffline;

  const pollSilently = useCallback(
    async (inquiryId: string): Promise<"approved" | "failed" | "pending" | "error"> => {
      if (pollInFlightRef.current) return "pending";
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOffline(true);
        return "error";
      }
      pollInFlightRef.current = true;
      try {
        const response = await fetch(
          `/api/verification/indian/digilocker/status?inquiryId=${encodeURIComponent(inquiryId)}`,
          { cache: "no-store" },
        );
        if (!response.ok) return "error";
        const data = (await response.json()) as {
          inquiryId?: string;
          maskedAadhaar?: string;
          registeredName?: string;
          status?: string;
          message?: string;
        };
        if (data.status === "approved") {
          onResult({
            maskedAadhaar: data.maskedAadhaar,
            registeredName: data.registeredName,
            status: "approved",
            message: data.message,
          });
          setWaitingForDigiLocker(false);
          setPopupClosedNotice(false);
          popupRef.current = null;
          onFeedback(null);
          void onStatusChanged();
          return "approved";
        }
        if (data.status === "failed") {
          onResult({
            maskedAadhaar: data.maskedAadhaar,
            registeredName: data.registeredName,
            status: "failed",
            message: data.message,
          });
          setWaitingForDigiLocker(false);
          setPopupClosedNotice(false);
          popupRef.current = null;
          onFeedback({
            tone: "error",
            text: data.message ?? "Verification wasn't completed. Please try again.",
          });
          void onStatusChanged();
          return "failed";
        }
        return "pending";
      } catch {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          setIsOffline(true);
        }
        return "error";
      } finally {
        pollInFlightRef.current = false;
      }
    },
    [onFeedback, onResult, onStatusChanged],
  );

  const checkDigiLockerStatus = useCallback(
    async (inquiryIdOverride?: string) => {
      const id = inquiryIdOverride ?? activeInquiryRef.current ?? undefined;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOffline(true);
        onFeedback({
          tone: "info",
          text: "You appear to be offline. Reconnect to the internet and try checking status again.",
        });
        return;
      }
      setCheckingDigiLocker(true);
      onFeedback(null);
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
        if (data.inquiryId) setActiveInquiryId(data.inquiryId);
        onResult({
          maskedAadhaar: data.maskedAadhaar,
          registeredName: data.registeredName,
          status: data.status,
          message: data.message,
        });
        if (data.status === "approved") {
          setWaitingForDigiLocker(false);
          setPopupClosedNotice(false);
          popupRef.current = null;
          onFeedback(null);
        } else if (data.status === "failed") {
          setWaitingForDigiLocker(false);
          setPopupClosedNotice(false);
          popupRef.current = null;
          onFeedback({
            tone: "error",
            text: data.message ?? "Verification wasn't completed. Please try again.",
          });
        } else {
          onFeedback({
            tone: "info",
            text: data.message ?? "Waiting for DigiLocker verification.",
          });
        }
        void onStatusChanged();
      } catch (err) {
        onFeedback({
          tone: "error",
          text: err instanceof Error ? err.message : "Unable to check DigiLocker status.",
        });
      } finally {
        setCheckingDigiLocker(false);
      }
    },
    [onFeedback, onResult, onStatusChanged, setActiveInquiryId],
  );

  const startDigiLocker = useCallback(
    async (consent: boolean) => {
      if (!consent) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOffline(true);
        onFeedback({
          tone: "error",
          text: "No internet connection. Please reconnect and try starting DigiLocker again.",
        });
        return;
      }
      setStartingDigiLocker(true);
      setPopupClosedNotice(false);
      onFeedback(null);

      // Open the tab synchronously inside the click gesture without "noopener"
      // so window.open returns a usable handle (prevents double-open AND lets us
      // detect when the user closes the DigiLocker tab).
      const popup = window.open("", "_blank");
      if (popup && popup.document) {
        popup.document.title = "Opening DigiLocker…";
        popup.document.body.innerHTML =
          '<p style="font-family:system-ui,sans-serif;padding:2rem;color:#334155;">Redirecting securely to DigiLocker…</p>';
      }

      try {
        const response = await fetch("/api/verification/indian/digilocker/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent }),
        });
        const data = (await response.json()) as {
          redirectionUrl?: string;
          inquiryId?: string;
          error?: string;
        };
        if (!response.ok || !data.redirectionUrl) {
          throw new Error(data.error ?? "Unable to start DigiLocker verification.");
        }
        if (data.inquiryId) setActiveInquiryId(data.inquiryId);
        void onStatusChanged();

        if (popup && !popup.closed) {
          popup.location.replace(data.redirectionUrl);
          popupRef.current = popup;
          setWaitingForDigiLocker(true);
          onFeedback({
            tone: "info",
            text: "DigiLocker opened in a new tab. Once you finish, this page updates automatically.",
          });
          return;
        }

        // Fallback when popups are blocked (e.g. mobile browsers): open in the same tab.
        // On return (?authbridge=digilocker), the mount effect checks status and cleans the URL.
        window.location.assign(data.redirectionUrl);
      } catch (err) {
        if (popup && !popup.closed) popup.close();
        popupRef.current = null;
        onFeedback({
          tone: "error",
          text: err instanceof Error ? err.message : "Unable to start DigiLocker verification.",
        });
      } finally {
        setStartingDigiLocker(false);
      }
    },
    [onFeedback, onStatusChanged, setActiveInquiryId],
  );

  const cancelWaiting = useCallback(() => {
    setWaitingForDigiLocker(false);
    setPopupClosedNotice(false);
    onFeedback({
      tone: "info",
      text: "Auto-check stopped. If you finish DigiLocker later, click 'Check DigiLocker Status' anytime.",
    });
  }, [onFeedback]);

  // Listen for browser online / offline transitions (sync after mount to avoid hydration mismatch)
  useEffect(() => {
    setIsOffline(!navigator.onLine);
    const handleOffline = () => {
      setIsOffline(true);
    };
    const handleOnline = () => {
      setIsOffline(false);
      const id = activeInquiryRef.current;
      if (id && !isAadhaarVerified && !isRejectedForActiveInquiry) {
        void pollSilently(id);
      }
    };
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [isAadhaarVerified, isRejectedForActiveInquiry, pollSilently]);

  // Handle same-tab redirect return (?authbridge=digilocker) & clean up URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const abFlag = params.get("authbridge");
    const inquiryId = params.get("inquiryId") || params.get("ts_trans_id") || "";
    if (!abFlag && !inquiryId) return;

    const cleanParams = new URLSearchParams(window.location.search);
    cleanParams.delete("authbridge");
    cleanParams.delete("inquiryId");
    cleanParams.delete("ts_trans_id");
    const nextSearch = cleanParams.toString();
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState({}, "", cleanUrl);

    if (inquiryId) setActiveInquiryId(inquiryId);
    void checkDigiLockerStatus(inquiryId || undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll status while waiting + re-check on tab focus / visibilitychange + detect popup close
  useEffect(() => {
    if (!activeInquiryId || isAadhaarVerified || isRejectedForActiveInquiry) return;

    const checkIfVisible = () => {
      if (document.visibilityState === "visible" && !isOfflineRef.current) {
        void pollSilently(activeInquiryId);
      }
    };

    window.addEventListener("focus", checkIfVisible);
    document.addEventListener("visibilitychange", checkIfVisible);

    let pollIntervalId: number | undefined;
    let popupWatchId: number | undefined;

    if (waitingForDigiLocker) {
      let attempts = 0;
      pollIntervalId = window.setInterval(() => {
        if (document.visibilityState !== "visible" || isOfflineRef.current) return;
        attempts += 1;
        if (attempts > MAX_POLL_ATTEMPTS) {
          if (pollIntervalId !== undefined) window.clearInterval(pollIntervalId);
          setWaitingForDigiLocker(false);
          onFeedback({
            tone: "info",
            text: "Auto-check paused after waiting. Still finishing OTP? Click 'Check DigiLocker Status' when done, or 'Verify via DigiLocker' to reopen.",
          });
          return;
        }
        void pollSilently(activeInquiryId);
      }, POLL_INTERVAL_MS);

      // Watch for the user closing the DigiLocker tab before completing OTP
      popupWatchId = window.setInterval(() => {
        const popup = popupRef.current;
        if (!popup) return;
        try {
          if (popup.closed) {
            popupRef.current = null;
            if (popupWatchId !== undefined) window.clearInterval(popupWatchId);
            void (async () => {
              const outcome = await pollSilently(activeInquiryId);
              if (outcome === "pending" || outcome === "error") {
                setWaitingForDigiLocker(false);
                setPopupClosedNotice(true);
                onFeedback({
                  tone: "info",
                  text:
                    outcome === "error"
                      ? "DigiLocker tab was closed and we couldn't reach the server. Check your internet and click 'Check DigiLocker Status'."
                      : "DigiLocker tab was closed before finishing. If you completed it, click 'Check DigiLocker Status'. Otherwise click 'Verify via DigiLocker' to try again.",
                });
              }
            })();
          }
        } catch {
          // Cross-origin restrictions may block access in some browsers; polling still handles status.
        }
      }, POPUP_CLOSE_CHECK_MS);
    }

    return () => {
      window.removeEventListener("focus", checkIfVisible);
      document.removeEventListener("visibilitychange", checkIfVisible);
      if (pollIntervalId !== undefined) window.clearInterval(pollIntervalId);
      if (popupWatchId !== undefined) window.clearInterval(popupWatchId);
    };
  }, [
    activeInquiryId,
    isAadhaarVerified,
    isRejectedForActiveInquiry,
    waitingForDigiLocker,
    pollSilently,
    onFeedback,
  ]);

  return {
    startingDigiLocker,
    checkingDigiLocker,
    waitingForDigiLocker,
    isOffline,
    popupClosedNotice,
    startDigiLocker,
    checkDigiLockerStatus,
    cancelWaiting,
  };
}
