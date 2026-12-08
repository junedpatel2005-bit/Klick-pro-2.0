"use client";

import { Check } from "lucide-react";
import { getPasswordChecks } from "@/lib/password-validation";

interface PasswordRequirementsProps {
  password: string;
  id?: string;
  className?: string;
}

/**
 * Displays live password requirement checks with circle indicators that turn green
 * as each rule is satisfied. Hidden while the password input is empty.
 */
export function PasswordRequirements({
  password,
  id = "password-requirements",
  className = "",
}: PasswordRequirementsProps) {
  if (!password) {
    return null;
  }

  const checks = getPasswordChecks(password);

  return (
    <div
      id={id}
      aria-live="polite"
      className={`rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5 ${className}`.trim()}
    >
      <p className="mb-2 text-xs font-medium text-foreground/80">Password must include:</p>
      <ul className="space-y-1.5">
        {checks.map((item) => (
          <li
            key={item.key}
            className={`flex items-center gap-2 text-xs transition-colors duration-200 ${
              item.met
                ? "font-medium text-emerald-700 dark:text-emerald-400"
                : "text-muted-foreground"
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-all duration-200 ${
                item.met
                  ? "border-emerald-500 bg-emerald-500 text-white shadow-xs"
                  : "border-muted-foreground/40 bg-background"
              }`}
            >
              {item.met ? <Check className="h-2.5 w-2.5 stroke-[3]" /> : null}
            </span>
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
