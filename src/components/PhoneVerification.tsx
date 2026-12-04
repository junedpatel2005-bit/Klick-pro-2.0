"use client";

import { useRef, useState } from "react";
import { CheckCircle2, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { countryCodes } from "@/lib/country-codes";
import { isValidPhoneNumber, phoneValidationMessage } from "@/lib/phone-validation";
import { cn } from "@/lib/utils";

export function PhoneVerification({
  role,
  initialPhone,
  onVerified,
}: {
  role: "CLIENT" | "PROFESSIONAL";
  initialPhone?: string | null;
  onVerified?: () => void;
}) {
  const initialCountry = countryCodes.find((country) => initialPhone?.startsWith(country.code));
  const [countryCode, setCountryCode] = useState(initialCountry?.code ?? "+91");
  const [phone, setPhone] = useState(
    initialPhone && initialCountry
      ? initialPhone.slice(initialCountry.code.length)
      : (initialPhone ?? ""),
  );
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [verified, setVerified] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fullPhone = `${countryCode}${phone.replace(/\D/g, "")}`;

  async function sendCode() {
    setMessage(null);
    setIsError(false);
    if (!isValidPhoneNumber(phone, countryCode)) {
      setIsError(true);
      setMessage(phoneValidationMessage(countryCode));
      return;
    }
    setPending(true);
    const response = await fetch("/api/v1/auth/send-phone-otp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: fullPhone, role }),
    });
    const result = (await response.json()) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setIsError(true);
      return setMessage(result.error ?? "Unable to send the verification code.");
    }
    setSent(true);
    setCode("");
    setIsError(false);
    setMessage(null);
    inputRef.current?.focus();
  }

  async function verify() {
    setMessage(null);
    setIsError(false);
    if (code.length !== 4 && code.length !== 6) {
      setIsError(true);
      return setMessage("Enter the 4-digit or 6-digit verification code.");
    }
    setPending(true);
    const response = await fetch("/api/v1/auth/verify-phone", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: fullPhone, code, role }),
    });
    const result = (await response.json()) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setIsError(true);
      return setMessage(result.error ?? "Unable to verify this phone number.");
    }
    setIsError(false);
    setVerified(true);
    setSent(false);
    setMessage(null);
    onVerified?.();
  }

  return (
    <div className="space-y-3 rounded-xl border border-border/70 bg-background p-4">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="profile-phone" className="text-sm font-medium text-foreground">
          Phone number
        </Label>
        {verified ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            Verified
          </span>
        ) : null}
      </div>
      <div className="grid grid-cols-[120px_minmax(0,1fr)_auto] gap-2">
        <div className="relative">
          <select
            value={countryCode}
            onChange={(event) => setCountryCode(event.target.value)}
            disabled={verified}
            aria-label="Country dialing code"
            className="h-10 w-full appearance-none rounded-lg border border-input bg-background px-3 pr-7 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {countryCodes.map((country) => (
              <option key={country.code} value={country.code}>
                {country.code} {country.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            strokeWidth={1.75}
          />
        </div>
        <Input
          id="profile-phone"
          value={phone}
          onChange={(event) => {
            setPhone(event.target.value);
            setVerified(false);
          }}
          type="tel"
          inputMode="numeric"
          placeholder="98765 43210"
          disabled={verified}
          className="h-10 tabular-nums"
        />
        {!verified && (
          <Button
            type="button"
            variant="outline"
            onClick={sendCode}
            disabled={pending}
            className="h-10 px-4 text-sm"
          >
            {sent ? "Resend" : "Verify"}
          </Button>
        )}
      </div>
      {sent && !verified ? (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Input
            ref={inputRef}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            maxLength={6}
            inputMode="numeric"
            placeholder="Enter 6-digit code"
            className="h-10 font-mono tracking-[0.2em] tabular-nums"
          />
          <Button type="button" onClick={verify} disabled={pending} className="h-10 px-4">
            Confirm
          </Button>
        </div>
      ) : null}
      {message && (
        <p
          className={cn(
            "text-sm",
            isError ? "text-destructive" : "font-medium text-emerald-600 dark:text-emerald-400",
          )}
        >
          {message}
        </p>
      )}
    </div>
  );
}
