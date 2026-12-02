import Link from "next/link";
import { LogIn, UserPlus } from "lucide-react";

/**
 * Shared Login + Register call-to-action pair rendered on public pages
 * whenever a visitor is not signed in.
 */
export function GuestAuthActions({
  align = "left",
  variant = "light",
  size = "lg",
  fullWidth = false,
  loginLabel = "Log in",
  registerLabel = "Register",
  loginHref = "/login",
  registerHref = "/signup",
  className = "",
}: {
  align?: "left" | "center";
  variant?: "light" | "dark";
  size?: "sm" | "md" | "lg";
  fullWidth?: boolean;
  loginLabel?: string;
  registerLabel?: string;
  loginHref?: string;
  registerHref?: string;
  className?: string;
}) {
  const paddingClass =
    size === "sm"
      ? "px-4 py-2 text-xs"
      : size === "md"
        ? "px-5 py-2.5 text-xs sm:text-sm"
        : "px-6 py-3 text-sm";

  const secondaryClass =
    variant === "dark"
      ? "border border-white/30 bg-white/10 text-white hover:bg-white/20"
      : "border border-slate-300 bg-white text-slate-800 shadow-xs hover:bg-slate-50";

  const alignClass = align === "center" ? "justify-center" : "";
  const widthClass = fullWidth ? "flex-1 justify-center" : "";

  return (
    <div className={`flex flex-wrap items-center gap-3 ${alignClass} ${className}`.trim()}>
      <Link
        href={loginHref}
        prefetch={false}
        className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:scale-[0.98] ${secondaryClass} ${paddingClass} ${widthClass}`}
      >
        <LogIn className="h-4 w-4 shrink-0" />
        <span>{loginLabel}</span>
      </Link>
      <Link
        href={registerHref}
        prefetch={false}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-cta font-semibold text-cta-foreground shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:bg-cta/90 hover:shadow-md active:translate-y-0 active:scale-[0.98] ${paddingClass} ${widthClass}`}
      >
        <UserPlus className="h-4 w-4 shrink-0" />
        <span>{registerLabel}</span>
      </Link>
    </div>
  );
}
