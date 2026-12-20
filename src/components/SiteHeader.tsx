"use client";

import Link from "next/link";
import { fetchCurrentUser } from "@/lib/current-user";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ClientAccountMenu } from "@/components/ClientAccountMenu";
import { Logo } from "./Logo";
import { Menu, X, Mail, Phone, ChevronRight } from "lucide-react";

const desktopLinks = [
  { to: "/", label: "Home" },
  { to: "/about", label: "About Us" },
  { to: "/how-it-works", label: "How It Works" },
  { to: "/services", label: "Services" },
  { to: "/for-clients", label: "For Clients" },
  { to: "/for-professionals", label: "For Professionals" },
  { to: "/pricing", label: "Pricing" },
  { to: "/faq", label: "FAQ" },
];

const mobileLinks = [
  { to: "/", label: "Home" },
  { to: "/services", label: "Services" },
  { to: "/how-it-works", label: "How It Works" },
  { to: "/for-clients", label: "For Clients" },
  { to: "/for-professionals", label: "For Professionals" },
  { to: "/pricing", label: "Pricing" },
  { to: "/faq", label: "FAQ" },
  { to: "/about", label: "About Us" },
  { to: "/contact", label: "Contact Support" },
];

export function SiteHeader({
  preview = false,
  onNavigate,
}: {
  preview?: boolean;
  onNavigate?: (href: string) => void;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<{ role: string } | null>(null);
  const [authResolved, setAuthResolved] = useState(false);

  useEffect(() => {
    void fetchCurrentUser()
      .then((data) => setUser(data.user ? { role: data.user.role ?? "" } : null))
      .catch(() => setUser(null))
      .finally(() => setAuthResolved(true));
  }, []);

  // Close mobile menu on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    if (open) {
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // Close mobile menu on route change
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const homeHref = user?.role === "PROFESSIONAL" ? "/professional-home" : "/";
  const dashboardHref =
    user?.role === "ADMIN"
      ? "/admin"
      : user?.role === "PROFESSIONAL"
        ? "/professional/dashboard"
        : "/dashboard";

  return (
    <>
      <header
        onClickCapture={
          preview
            ? (event) => {
                const link = (event.target as HTMLElement).closest("a");
                if (link) {
                  event.preventDefault();
                  onNavigate?.(link.getAttribute("href") ?? "/");
                }
              }
            : undefined
        }
        className={`${
          preview ? "sticky top-0" : "fixed top-0 inset-x-0"
        } z-40 w-full border-b border-border/60 bg-background/95 backdrop-blur-md supports-[backdrop-filter]:bg-background/85`}
      >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-5 xl:gap-8">
          <div className="shrink-0">
            <Logo preview={preview} />
          </div>
          <nav className="hidden items-center gap-4 xl:gap-5 lg:flex" aria-label="Desktop Navigation">
            {desktopLinks.map((l) => {
              const active =
                l.to === "/"
                  ? pathname === homeHref
                  : pathname === l.to || pathname.startsWith(`${l.to}/`);
              return (
                <Link
                  key={l.to}
                  href={l.to === "/" ? homeHref : l.to}
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={`relative whitespace-nowrap px-1 py-2 text-sm transition-colors duration-200 after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 after:rounded-full after:transition-transform after:duration-200 ${
                    active
                      ? "font-semibold text-primary after:scale-x-100 after:bg-primary"
                      : "text-muted-foreground after:scale-x-0 hover:text-foreground hover:after:scale-x-100 hover:after:bg-primary/40"
                  }`}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Desktop Actions */}
        <div className="hidden shrink-0 items-center gap-2 lg:flex">
          {!authResolved ? (
            <div className="flex items-center gap-2" aria-hidden="true">
              <div className="h-9 w-24 animate-pulse rounded-xl bg-muted/70" />
            </div>
          ) : user ? (
            <div className="flex items-center gap-2">
              <div className="hidden sm:block">
                <ClientAccountMenu />
              </div>
            </div>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/login" prefetch={false}>
                  Log in
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/signup" prefetch={false}>
                  Sign up
                </Link>
              </Button>
            </>
          )}
          {user?.role === "CLIENT" ? (
            <Button
              asChild
              size="sm"
              className="bg-cta text-cta-foreground hover:bg-cta/90 shadow-soft"
            >
              <Link href="/post-job" prefetch={false}>
                Post a Job
              </Link>
            </Button>
          ) : null}
        </div>

        {/* Mobile Hamburger Toggle */}
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-border/80 bg-surface text-foreground shadow-2xs hover:bg-muted lg:hidden transition-colors"
          onClick={() => setOpen(!open)}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="mobile-navigation-menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Menu Dropdown */}
      {open && (
        <div
          id="mobile-navigation-menu"
          className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border bg-background/98 shadow-xl backdrop-blur-md lg:hidden animate-in fade-in-0 slide-in-from-top-2 duration-150"
        >
          <div className="mx-auto flex max-w-7xl flex-col px-4 py-4 space-y-3">
            {/* Nav links */}
            <nav className="flex flex-col space-y-1" aria-label="Mobile Navigation">
              {mobileLinks.map((l) => {
                const active =
                  l.to === "/"
                    ? pathname === homeHref
                    : pathname === l.to || pathname.startsWith(`${l.to}/`);
                return (
                  <Link
                    key={l.to}
                    href={l.to === "/" ? homeHref : l.to}
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    className={`group flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-200 ${
                      active
                        ? "bg-primary/10 font-semibold text-primary"
                        : "text-foreground hover:translate-x-0.5 hover:bg-muted"
                    }`}
                    onClick={() => setOpen(false)}
                  >
                    <span>{l.label}</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </Link>
                );
              })}
            </nav>

            {/* Auth Actions */}
            <div className="pt-2 border-t border-border flex flex-col gap-2">
              {!authResolved ? (
                <div className="h-10 w-full animate-pulse rounded-xl bg-muted/70" aria-hidden="true" />
              ) : user ? (
                <>
                  <Button asChild size="default" className="w-full">
                    <Link href={dashboardHref} prefetch={false} onClick={() => setOpen(false)}>
                      Go to Dashboard
                    </Link>
                  </Button>
                  {user.role === "CLIENT" && (
                    <Button
                      asChild
                      size="default"
                      className="w-full bg-cta text-cta-foreground hover:bg-cta/90"
                    >
                      <Link href="/post-job" prefetch={false} onClick={() => setOpen(false)}>
                        Post a Job
                      </Link>
                    </Button>
                  )}
                </>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Button asChild variant="outline" size="default" className="w-full">
                    <Link href="/login" prefetch={false} onClick={() => setOpen(false)}>
                      Log in
                    </Link>
                  </Button>
                  <Button
                    asChild
                    size="default"
                    className="w-full bg-cta text-cta-foreground hover:bg-cta/90 shadow-soft"
                  >
                    <Link href="/signup" prefetch={false} onClick={() => setOpen(false)}>
                      Sign up
                    </Link>
                  </Button>
                </div>
              )}
            </div>

            {/* Mobile Contact Quick Bar */}
            <div className="pt-3 border-t border-border/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs text-muted-foreground">
              <Link
                href="/contact"
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-primary transition-colors py-1"
              >
                <Phone className="h-3.5 w-3.5 text-primary" />
                <span>Contact Support</span>
              </Link>
              <a
                href="mailto:support@klick-pro.com"
                className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-primary transition-colors py-1"
              >
                <Mail className="h-3.5 w-3.5 text-primary" />
                <span>support@klick-pro.com</span>
              </a>
            </div>
          </div>
        </div>
      )}
      </header>
      {!preview && <div className="h-16 w-full shrink-0" aria-hidden="true" />}
    </>
  );
}
