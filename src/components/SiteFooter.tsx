import Link from "next/link";
import { Logo } from "./Logo";
import { Mail, MessageSquare, MapPin, ShieldCheck } from "lucide-react";

export function SiteFooter() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-border bg-ink text-ink-foreground">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-6 lg:px-8">
        {/* Brand Column */}
        <div className="lg:col-span-2">
          <Logo className="text-white text-xl" />
          <p className="mt-4 max-w-sm text-sm text-white/70 leading-relaxed">
            The trusted marketplace where clients meet vetted professionals. Post jobs, hire
            verified specialists, track work, and pay safely with milestone escrow protection.
          </p>

          {/* Direct Clickable Contact Details */}
          <div className="mt-5 space-y-2.5 text-xs text-white/80">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary shrink-0" />
              <a
                href="mailto:support@klick-pro.com"
                className="inline-block transition-all duration-200 hover:translate-x-0.5 hover:text-white underline-offset-4 hover:underline"
              >
                support@klick-pro.com
              </a>
            </div>
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary shrink-0" />
              <Link
                href="/contact"
                className="inline-block transition-all duration-200 hover:translate-x-0.5 hover:text-white underline-offset-4 hover:underline font-medium"
              >
                Contact Support Desk
              </Link>
            </div>
            <div className="mt-3.5 max-w-sm space-y-1.5 border-t border-white/10 pt-3.5">
              <div className="flex items-start gap-2 text-white/95">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <a
                  href="https://www.google.com/maps/search/?api=1&query=A-17%2C%20Chikuwadi%2C%20Rang%20Avdhut%20Park%20Society%2C%20Tarsadi%2C%20Surat%2C%20Gujarat%20394120"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block font-semibold leading-relaxed transition-all duration-200 hover:translate-x-0.5 hover:text-white underline-offset-4 hover:underline"
                >
                  A-17, Chikuwadi, Rang Avdhut Park Society, Tarsadi, Surat, Gujarat — 394120
                </a>
              </div>
              <div className="flex items-center gap-2 text-white">
                <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
                <span className="font-bold">GST No: 24DNGPS4196M1Z9</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Navigation Columns (top-aligned cleanly across desktop + 2x2 grid on mobile) */}
        <div className="lg:col-span-4 grid grid-cols-2 gap-8 sm:grid-cols-4 sm:gap-10 lg:pt-1 lg:pl-8">
          {/* Marketplace Links */}
          <FooterCol
            title="Marketplace"
            links={[
              { l: "Find Services", to: "/services" },
              { l: "How It Works", to: "/how-it-works" },
              { l: "For Clients", to: "/for-clients" },
              { l: "For Professionals", to: "/for-professionals" },
              { l: "Transparent Pricing", to: "/pricing" },
            ]}
          />

          {/* Platform Links */}
          <FooterCol
            title="About"
            links={[
              { l: "About Us", to: "/about" },
              { l: "Careers", to: "/careers" },
              { l: "Blog & Guides", to: "/blog" },
              { l: "Trust & Safety", to: "/about#trust" },
            ]}
          />

          {/* Support Links */}
          <FooterCol
            title="Support"
            links={[
              { l: "Help & FAQ", to: "/faq" },
              { l: "Contact Support", to: "/contact" },
              { l: "Escrow Protection", to: "/how-it-works#escrow" },
              { l: "Dispute Assistance", to: "/faq#disputes" },
            ]}
          />

          {/* Legal Links */}
          <FooterCol
            title="Legal"
            links={[
              { l: "Privacy Policy", to: "/privacy-policy" },
              { l: "Terms of Service", to: "/terms" },
              { l: "Cookie Policy", to: "/cookies" },
            ]}
          />
        </div>
      </div>

      {/* Bottom Bar with Dynamic Year */}
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-center text-xs text-white/50 sm:flex-row sm:text-left sm:px-6 lg:px-8">
          <span>© {currentYear} Klick-Pro, Inc. All rights reserved.</span>
          <span>Made for trusted residential, commercial & industrial work.</span>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: { l: string; to: string }[] }) {
  return (
    <div>
      <h4 className="font-display text-sm font-semibold text-white tracking-wide">{title}</h4>
      <ul className="mt-4 space-y-2.5 text-sm text-white/65">
        {links.map((l) => (
          <li key={l.l}>
            <Link
              href={l.to}
              prefetch={false}
              className="group relative inline-flex items-center py-0.5 text-white/65 transition-all duration-200 hover:translate-x-1 hover:text-white"
            >
              <span className="relative after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-white/80 after:transition-transform after:duration-200 group-hover:after:scale-x-100">
                {l.l}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
