"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { AuthLayout } from "@/components/AuthLayout";
import { GoogleMark } from "@/components/GoogleMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { countryCodes } from "@/lib/country-codes";
import { isValidPhoneNumber, phoneValidationMessage } from "@/lib/phone-validation";
import { FullPageLogoLoader } from "@/components/FullPageLogoLoader";
import { LegalDocumentDialog } from "@/components/LegalDocumentDialog";
import { buildGoogleOAuthStartUrl, sanitizeAuthNextPath } from "@/lib/google-auth-client";
import { trackLogin } from "@/lib/analytics";
import type { LegalDocumentKey } from "@/lib/legal-content";

export default function Login() {
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [oauthEmail, setOauthEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [googlePasswordNotice, setGooglePasswordNotice] = useState<{
    email: string;
    message: string;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ email: "", password: "" });
  const [buttonScale, setButtonScale] = useState(1);
  const [nextPath, setNextPath] = useState<string | null>(null);
  const [profileSetupReminder, setProfileSetupReminder] = useState(false);
  const [loginMode, setLoginMode] = useState<"email" | "phone">("email");
  const [countryCode, setCountryCode] = useState("+91");
  const [phone, setPhone] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneCodeSent, setPhoneCodeSent] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [legalDoc, setLegalDoc] = useState<LegalDocumentKey | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errParam = params.get("oauthError");
    const emailParam = params.get("email")?.trim() || null;
    setOauthError(errParam);
    setOauthEmail(emailParam);
    if (emailParam && emailRef.current && !emailRef.current.value) {
      emailRef.current.value = emailParam;
    }
    if (errParam === "use-password-login") {
      window.requestAnimationFrame(() => passwordRef.current?.focus());
    }
    if (params.get("verified") === "1") {
      setNotice("Your email is already verified. Please log in to continue.");
    }
    const requestedPath = params.get("next");
    let reminderTimeout: number | undefined;
    if (
      params.get("profileSetup") === "1" ||
      requestedPath === "/professional/setup" ||
      requestedPath === "/client/setup" ||
      requestedPath === "/client-profile"
    ) {
      setProfileSetupReminder(true);
      reminderTimeout = window.setTimeout(() => setProfileSetupReminder(false), 10_000);
    }
    const safeNext = sanitizeAuthNextPath(requestedPath);
    if (safeNext) {
      setNextPath(safeNext);
    }
    return () => {
      if (reminderTimeout) window.clearTimeout(reminderTimeout);
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  function getPostLoginRedirect(resultRedirect?: string) {
    if (resultRedirect === "/verify") return resultRedirect;
    return nextPath ?? resultRedirect ?? "/dashboard";
  }

  const [googleLoading, setGoogleLoading] = useState(false);

  function startGoogleLogin() {
    setGoogleLoading(true);
    setError(null);
    setGooglePasswordNotice(null);
    window.location.href = buildGoogleOAuthStartUrl({
      intent: "login",
      nextPath,
    });
  }

  async function submit(event?: React.FormEvent<HTMLFormElement>) {
    if (event) event.preventDefault();
    if (pending) return;
    const email = (emailRef.current?.value ?? "").trim();
    const password = passwordRef.current?.value ?? "";
    const nextFieldErrors = {
      email: !email
        ? "Please enter your email."
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
          ? "Enter a valid email."
          : "",
      password: !password ? "Please enter your password." : "",
    };

    setFieldErrors(nextFieldErrors);
    if (nextFieldErrors.email || nextFieldErrors.password) {
      setError(null);
      if (nextFieldErrors.email) {
        emailRef.current?.focus();
      } else if (nextFieldErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setButtonScale(0.97);
    setTimeout(() => setButtonScale(1), 150);
    setPending(true);
    setError(null);
    setGooglePasswordNotice(null);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30_000);

    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
        signal: controller.signal,
      });
      const result = (await response.json().catch(() => null)) as
        | { code?: string; error?: string; message?: string; redirect?: string }
        | null;
      if (!response.ok) {
        if (result?.code === "GOOGLE_ACCOUNT_NO_PASSWORD") {
          setGooglePasswordNotice({
            email,
            message:
              result.error ??
              "You registered with Google. Please continue with Google to sign in, or set/change your password using Forgot password.",
          });
          setError(null);
          return;
        }
        setError(result?.error ?? result?.message ?? "Unable to sign in.");
        if (result?.redirect === "/verify")
          window.setTimeout(
            () => window.location.assign(`/verify?email=${encodeURIComponent(email)}`),
            900,
          );
        return;
      }
      try {
        window.sessionStorage.removeItem("klickpro_negative_wallet_alerted");
      } catch {
        // Ignore storage access errors
      }
      trackLogin("email");
      window.location.assign(getPostLoginRedirect(result?.redirect));
    } catch (caught) {
      setError(
        caught instanceof DOMException && caught.name === "AbortError"
          ? "Sign-in is taking too long. Please try again."
          : "Unable to sign in. Please check your connection and try again.",
      );
    } finally {
      window.clearTimeout(timeout);
      setPending(false);
    }
  }

  async function sendPhoneCode(isResend = false) {
    if (pending || resendingOtp) return;
    if (isResend && resendCooldown > 0) return;
    setError(null);
    setNotice(null);
    if (!isValidPhoneNumber(phone, countryCode)) {
      setError(phoneValidationMessage(countryCode));
      return;
    }
    if (isResend) {
      setResendingOtp(true);
    } else {
      setPending(true);
    }
    try {
      const response = await fetch("/api/v1/auth/send-phone-login-otp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: `${countryCode}${phone.replace(/\D/g, "")}` }),
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error ?? "Unable to send the verification code.");
        return;
      }
      setPhoneCodeSent(true);
      setPhoneCode("");
      setResendCooldown(30);
      setError(null);
      setNotice(
        isResend
          ? "A new verification code has been sent to your phone."
          : "Verification code sent to your phone.",
      );
    } catch {
      setNotice(null);
      setError("Unable to send verification code. Please check your connection.");
    } finally {
      if (isResend) {
        setResendingOtp(false);
      } else {
        setPending(false);
      }
    }
  }

  async function submitPhone(event?: React.FormEvent<HTMLFormElement>) {
    if (event) event.preventDefault();
    if (pending) return;
    setError(null);
    setNotice(null);
    if (!isValidPhoneNumber(phone, countryCode)) {
      setError(phoneValidationMessage(countryCode));
      return;
    }
    if (!phoneCodeSent) {
      await sendPhoneCode();
      return;
    }
    if (phoneCode.length !== 4 && phoneCode.length !== 6) {
      setError("Enter the 4-digit or 6-digit verification code.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/v1/auth/login-phone", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          phone: `${countryCode}${phone.replace(/\D/g, "")}`,
          code: phoneCode,
        }),
      });
      const result = (await response.json()) as { error?: string; redirect?: string };
      if (!response.ok) {
        setError(result.error ?? "Unable to sign in with your phone.");
        if (result.redirect === "/verify")
          window.setTimeout(() => window.location.assign("/verify?reason=verify-first"), 900);
        return;
      }
      try {
        window.sessionStorage.removeItem("klickpro_negative_wallet_alerted");
      } catch {
        // Ignore storage access errors
      }
      trackLogin("phone_otp");
      window.location.assign(getPostLoginRedirect(result.redirect));
    } catch {
      setError("Unable to sign in. Please check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <FullPageLogoLoader
        active={pending || googleLoading}
        title={googleLoading ? "Connecting with Google…" : "Signing in to Klick-Pro…"}
        subtitle={
          googleLoading
            ? "Authenticating with your Google profile…"
            : "Verifying credentials and loading your workspace…"
        }
        overlay
      />
      <AuthLayout
        title="Welcome back"
        subtitle="Log in to continue to your dashboard."
        hideAside
        footer={
          <div className="space-y-3">
            <p>
              Don&apos;t have an account?{" "}
              <Link href="/signup" className="text-primary hover:underline font-semibold">
                Sign up
              </Link>
            </p>
            <p className="text-xs text-muted-foreground">
              By logging in, you agree to our{" "}
              <button
                type="button"
                onClick={() => setLegalDoc("terms")}
                className="text-primary hover:underline font-medium underline underline-offset-2"
              >
                Terms and Conditions
              </button>{" "}
              and{" "}
              <button
                type="button"
                onClick={() => setLegalDoc("privacy")}
                className="text-primary hover:underline font-medium underline underline-offset-2"
              >
                Privacy Policy
              </button>
              .
            </p>
          </div>
        }
      >
        {profileSetupReminder ? (
          <div
            role="status"
            className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <p className="font-semibold">Your profile setup is remaining.</p>
            <p className="mt-1 text-amber-800">Sign in to continue setting up your profile.</p>
          </div>
        ) : null}
        <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-border/70 bg-muted/70 p-1">
          <button
            type="button"
            onClick={() => {
              setLoginMode("email");
              setError(null);
              setNotice(null);
              setGooglePasswordNotice(null);
            }}
            className={cn(
              "rounded-lg px-4 py-2.5 text-sm font-semibold transition-all",
              loginMode === "email" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            Email
          </button>
          <button
            type="button"
            onClick={() => {
              setLoginMode("phone");
              setError(null);
              setGooglePasswordNotice(null);
            }}
            className={cn(
              "rounded-lg px-4 py-2.5 text-sm font-semibold transition-all",
              loginMode === "phone" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            Phone OTP
          </button>
        </div>
        {loginMode === "email" ? (
          <form onSubmit={submit} noValidate className="space-y-5">
            <Button
              type="button"
              variant="outline"
              disabled={pending || googleLoading}
              className="h-11 w-full transition-transform hover:-translate-y-0.5"
              onClick={startGoogleLogin}
            >
              {googleLoading ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Connecting to Google…
                </span>
              ) : (
                <span className="inline-flex items-center gap-2">
                  <GoogleMark />
                  Continue with Google
                </span>
              )}
            </Button>
            {oauthError === "google-not-configured" ? (
              <p className="text-sm text-destructive">
                Google sign-in has not been configured yet.
              </p>
            ) : null}
            {oauthError === "access_denied" ? (
              <p className="text-sm text-muted-foreground">
                Google sign-in was cancelled.
              </p>
            ) : null}
            {oauthError === "account-not-registered" ? (
              <p className="text-sm text-destructive">
                No account is registered with this Google email. Please{" "}
                <Link href="/signup" className="font-semibold underline underline-offset-2">
                  sign up first
                </Link>
                .
              </p>
            ) : null}
            {oauthError === "use-password-login" ? (
              <div
                role="alert"
                className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950"
              >
                <p className="font-medium">
                  This email is registered with a password. Please enter your password below to log
                  in.
                </p>
                <p className="mt-1 text-xs text-amber-800">
                  Forgot your password?{" "}
                  <Link
                    href={
                      oauthEmail
                        ? `/forgot-password?email=${encodeURIComponent(oauthEmail)}`
                        : "/forgot-password"
                    }
                    className="font-semibold underline underline-offset-2"
                  >
                    Reset it here
                  </Link>
                  .
                </p>
              </div>
            ) : null}
            {oauthError === "admin-oauth-disabled" ? (
              <p className="text-sm text-destructive">
                Administrator accounts cannot sign in with Google. Please use the Admin Portal.
              </p>
            ) : null}
            {oauthError === "account-inactive" ? (
              <p className="text-sm text-destructive">
                This account is disabled. Please contact admin or support team.
              </p>
            ) : null}
            {oauthError &&
            ![
              "google-not-configured",
              "access_denied",
              "account-not-registered",
              "use-password-login",
              "admin-oauth-disabled",
              "account-inactive",
            ].includes(oauthError) ? (
              <p className="text-sm text-destructive">
                Google sign-in could not be completed. Please try again.
              </p>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="email" className="block">
                Email
              </Label>
              <Input
                id="email"
                name="email"
                type="email"
                required
                disabled={pending}
                ref={emailRef}
                placeholder="you@example.com"
                aria-invalid={Boolean(fieldErrors.email)}
                className={cn("h-11", fieldErrors.email ? "border-destructive" : "")}
                onChange={() => {
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: "" }));
                  if (error) setError(null);
                  if (googlePasswordNotice) setGooglePasswordNotice(null);
                }}
              />
              {fieldErrors.email ? (
                <p className="text-xs text-destructive">{fieldErrors.email}</p>
              ) : null}
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link href="/forgot-password" className="text-xs text-primary hover:underline">
                  Forgot?
                </Link>
              </div>
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  disabled={pending}
                  ref={passwordRef}
                  placeholder="••••••••"
                  aria-invalid={Boolean(fieldErrors.password)}
                  className={cn("h-11 pr-11", fieldErrors.password ? "border-destructive" : "")}
                  onChange={() => {
                    if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: "" }));
                    if (error) setError(null);
                    if (googlePasswordNotice) setGooglePasswordNotice(null);
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={pending}
                  className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {fieldErrors.password ? (
                <p className="text-xs text-destructive">{fieldErrors.password}</p>
              ) : null}
            </div>
            {googlePasswordNotice ? (
              <div
                role="alert"
                className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950"
              >
                <p className="font-medium">{googlePasswordNotice.message}</p>
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <button
                    type="button"
                    disabled={pending || googleLoading}
                    onClick={startGoogleLogin}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-foreground shadow-sm ring-1 ring-border hover:bg-muted"
                  >
                    <GoogleMark />
                    Continue with Google
                  </button>
                  <Link
                    href={`/forgot-password?email=${encodeURIComponent(googlePasswordNotice.email)}`}
                    className="text-primary underline underline-offset-2 hover:text-primary/80"
                  >
                    Set / Change Password via Forgot password
                  </Link>
                </div>
              </div>
            ) : null}
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button
              type="submit"
              disabled={pending}
              aria-busy={pending}
              className={cn(
                "relative h-11 w-full overflow-hidden transition-all duration-200",
                pending && "cursor-wait opacity-90",
              )}
              style={{ transform: `scale(${buttonScale})` }}
            >
              {pending ? (
                <span className="inline-flex items-center justify-center gap-2 text-sm font-semibold">
                  <Loader2 className="h-4 w-4 animate-spin text-white" />
                  Signing in…
                </span>
              ) : (
                <span className="inline-flex items-center justify-center gap-2 text-sm font-semibold">
                  Log in <ArrowRight className="h-4 w-4" />
                </span>
              )}
            </Button>
          </form>
        ) : (
          <form onSubmit={submitPhone} noValidate className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="login-phone" className="block">
                Registered phone number
              </Label>
              <div className="flex items-center gap-2">
                <select
                  value={countryCode}
                  disabled={pending || resendingOtp}
                  onChange={(event) => {
                    setCountryCode(event.target.value);
                    setPhoneCodeSent(false);
                    setPhoneCode("");
                    setResendCooldown(0);
                    setNotice(null);
                    setError(null);
                  }}
                  className="h-11 w-[108px] shrink-0 rounded-lg border border-input bg-background px-2.5 text-sm shadow-sm outline-none transition focus:border-ring focus:ring-1 focus:ring-ring disabled:opacity-50"
                >
                  {countryCodes.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.flag} {country.code}
                    </option>
                  ))}
                </select>
                <Input
                  id="login-phone"
                  value={phone}
                  disabled={pending || resendingOtp}
                  onChange={(event) => {
                    setPhone(event.target.value.replace(/[^\d\s-]/g, ""));
                    setPhoneCodeSent(false);
                    setPhoneCode("");
                    setResendCooldown(0);
                    setNotice(null);
                    setError(null);
                  }}
                  type="tel"
                  inputMode="numeric"
                  placeholder="98765 43210"
                  className="h-11 flex-1"
                  required
                />
              </div>
            </div>
            {phoneCodeSent && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="phone-code">Verification code</Label>
                  <button
                    type="button"
                    onClick={() => void sendPhoneCode(true)}
                    disabled={pending || resendingOtp || resendCooldown > 0}
                    className="text-xs font-semibold text-primary hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
                  >
                    {resendingOtp
                      ? "Sending…"
                      : resendCooldown > 0
                        ? `Resend OTP in ${resendCooldown}s`
                        : "Resend OTP"}
                  </button>
                </div>
                <Input
                  id="phone-code"
                  value={phoneCode}
                  disabled={pending || resendingOtp}
                  onChange={(event) =>
                    setPhoneCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Enter OTP (4 or 6 digits)"
                  className="h-11 tracking-[0.25em]"
                  required
                />
              </div>
            )}
            {notice ? (
              <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
                {notice}
              </p>
            ) : null}
            {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}
            <Button
              type="submit"
              disabled={pending || resendingOtp}
              className="h-11 w-full transition-all duration-200"
            >
              {pending ? (
                <span className="inline-flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-white" />
                  {phoneCodeSent ? "Signing in…" : "Sending OTP…"}
                </span>
              ) : phoneCodeSent ? (
                "Log in with OTP"
              ) : (
                "Send OTP"
              )}
            </Button>
          </form>
        )}
      </AuthLayout>
      <LegalDocumentDialog document={legalDoc} onClose={() => setLegalDoc(null)} />
    </>
  );
}
