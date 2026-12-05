"use client";

export type RazorpayTopUpOptions = {
  amount: number;
  onBusyChange?: (busy: boolean) => void;
  onCheckoutOpenChange?: (open: boolean) => void;
  onStatusMessage?: (message: string) => void;
  onSuccess?: (creditedAmount: number, message: string) => void | Promise<void>;
  onError?: (message: string) => void;
};

type RazorpayInstance = {
  open: () => void;
  on: (event: string, callback: (response: unknown) => void) => void;
};

type WindowWithRazorpay = Window & {
  Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
};

function loadRazorpayScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Payment checkout is only available in the browser."));
  }
  if ((window as WindowWithRazorpay).Razorpay) {
    return Promise.resolve();
  }
  const existingScript = document.querySelector<HTMLScriptElement>(
    'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
  );
  const script = existingScript ?? document.createElement("script");
  return new Promise<void>((resolve, reject) => {
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener(
      "error",
      () => reject(new Error("Unable to load payment checkout.")),
      { once: true },
    );
    if (!existingScript) {
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      document.body.appendChild(script);
    }
  });
}

export async function startRazorpayWalletTopUp({
  amount,
  onBusyChange,
  onCheckoutOpenChange,
  onStatusMessage,
  onSuccess,
  onError,
}: RazorpayTopUpOptions): Promise<void> {
  const topUp = Math.ceil(Number(amount));
  if (!topUp || topUp <= 0) return;

  if (typeof window !== "undefined" && !window.navigator.onLine) {
    onError?.("You appear to be offline. Please reconnect to the internet to fund your wallet.");
    return;
  }

  onBusyChange?.(true);
  try {
    const response = await fetch("/api/v1/wallet/deposit/order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amount: topUp }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      onBusyChange?.(false);
      onError?.(result?.error ?? "Unable to start wallet top-up.");
      return;
    }

    await loadRazorpayScript();

    const Razorpay = (window as WindowWithRazorpay).Razorpay;
    if (!Razorpay) {
      onBusyChange?.(false);
      onError?.("Payment checkout could not be loaded.");
      return;
    }

    onBusyChange?.(false);
    onCheckoutOpenChange?.(true);

    const rzp = new Razorpay({
      key: result.keyId,
      amount: result.amount,
      currency: result.currency || "INR",
      name: "Klick-Pro",
      description: "Wallet balance top-up",
      image: "/icon.png",
      order_id: result.orderId,
      prefill: {
        name: result.clientName || "Client User",
        email: result.clientEmail || "client@klick-pro.com",
        contact: result.clientPhone || "9876543210",
      },
      theme: { color: "#4f46e5" },
      handler: async (payment: {
        razorpay_payment_id: string;
        razorpay_order_id: string;
        razorpay_signature: string;
      }) => {
        onCheckoutOpenChange?.(false);
        onBusyChange?.(true);
        onStatusMessage?.("Verifying payment with bank…");
        try {
          const verified = await fetch("/api/v1/wallet/deposit/verify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              razorpayOrderId: payment.razorpay_order_id,
              razorpayPaymentId: payment.razorpay_payment_id,
              razorpaySignature: payment.razorpay_signature,
            }),
          });
          const data = await verified.json().catch(() => null);
          if (verified.ok) {
            const credited = Number(data?.amount ?? topUp);
            const msg = `✓ ₹${credited.toLocaleString("en-IN")} added to your wallet successfully!`;
            await onSuccess?.(credited, msg);
          } else {
            onError?.(data?.error ?? "Wallet funding verification failed.");
          }
        } catch {
          onStatusMessage?.("Verifying payment with server…");
          let resolved = false;
          for (let i = 0; i < 3; i++) {
            await new Promise((r) => setTimeout(r, 2000));
            try {
              const check = await fetch(
                `/api/v1/wallet/deposit/status?orderId=${encodeURIComponent(payment.razorpay_order_id)}`,
                { cache: "no-store" },
              );
              const checkData = await check.json().catch(() => null);
              if (checkData?.status === "COMPLETED") {
                resolved = true;
                const credited = Number(checkData?.amount ?? topUp);
                const msg = `✓ ₹${credited.toLocaleString("en-IN")} added to your wallet successfully!`;
                await onSuccess?.(credited, msg);
                break;
              }
            } catch {
              // retry
            }
          }
          if (!resolved) {
            onError?.(
              "Payment verification timed out. If your account was debited, your balance will update automatically within 1 minute.",
            );
          }
        } finally {
          onBusyChange?.(false);
        }
      },
      modal: {
        ondismiss: async () => {
          onCheckoutOpenChange?.(false);
          try {
            const statusRes = await fetch(
              `/api/v1/wallet/deposit/status?orderId=${encodeURIComponent(result.orderId)}`,
              { cache: "no-store" },
            );
            const statusData = await statusRes.json().catch(() => null);
            if (statusData?.status === "COMPLETED") {
              onBusyChange?.(false);
              const credited = Number(statusData?.amount ?? topUp);
              const msg = `✓ ₹${credited.toLocaleString("en-IN")} added to your wallet successfully!`;
              await onSuccess?.(credited, msg);
              return;
            }
          } catch {
            // fallback to fail
          }
          onBusyChange?.(false);
          void fetch("/api/v1/wallet/deposit/fail", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ orderId: result.orderId, reason: "Checkout cancelled." }),
          });
          onError?.("Checkout closed. No funds were debited.");
        },
      },
    });

    rzp.on("payment.failed", (response: unknown) => {
      onCheckoutOpenChange?.(false);
      onBusyChange?.(false);
      const res = response as { error?: { description?: string; reason?: string } };
      onError?.(res.error?.description || "Payment could not be completed.");
    });

    rzp.open();
  } catch (error: unknown) {
    onCheckoutOpenChange?.(false);
    onBusyChange?.(false);
    onError?.(error instanceof Error ? error.message : "Unable to load payment checkout.");
  }
}
