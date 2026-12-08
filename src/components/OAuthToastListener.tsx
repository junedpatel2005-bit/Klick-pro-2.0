"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";

const OAUTH_NOTICE_COOKIE = "klick_oauth_notice";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  const match = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : null;
}

function clearCookie(name: string) {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=; path=/; max-age=0; samesite=lax`;
}

/**
 * Displays one-time post-OAuth toast notices set by server redirects
 * (e.g. when an already-registered Google user signs in via the register page).
 */
export function OAuthToastListener() {
  const pathname = usePathname();

  useEffect(() => {
    const notice = readCookie(OAUTH_NOTICE_COOKIE);
    if (notice !== "already-registered-use-login") return;

    const timer = window.setTimeout(() => {
      clearCookie(OAUTH_NOTICE_COOKIE);
      toast.info("You are already registered", {
        id: "oauth-already-registered",
        description: "Please use the login page for login.",
        duration: 6000,
      });
    }, 100);

    return () => window.clearTimeout(timer);
  }, [pathname]);

  return null;
}
