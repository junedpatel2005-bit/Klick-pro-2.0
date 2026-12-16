"use client";

import Image from "next/image";
import {
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Factory,
  GraduationCap,
  HeartPulse,
  Home,
  Lock,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { GuestAuthActions } from "@/components/GuestAuthActions";
import { CmsBoxGroup, CmsPageProvider, CmsText, type PageTextsMap } from "@/components/cms/CmsText";

const ROLE_OVERVIEW_CARDS = [
  {
    id: "client-role",
    badgeClass: "bg-blue-50 text-blue-700",
    accentIconBg: "bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white",
    icon: "briefcase",
    defaults: {
      badge: "For Clients Hiring",
      title: "Find Trusted Professionals Without Guesswork",
      description:
        "Whether it is a home repair, commercial fit-out, software build, or industrial maintenance, post once and compare structured quotes from KYC-verified specialists.",
      p1: "Post jobs for ₹0 across Residential, Commercial, Industrial & Remote work",
      p2: "Review verified credentials, ratings, and transparent pricing side-by-side",
      p3: "100% Milestone Escrow safety — funds release only after you approve deliverables",
      p4: "Built-in chat, timeline milestones, and dispute support in one workspace",
    },
  },
  {
    id: "pro-role",
    badgeClass: "bg-emerald-50 text-emerald-700",
    accentIconBg: "bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white",
    icon: "userCheck",
    defaults: {
      badge: "For Professionals Working",
      title: "Win Quality Projects & Keep 100% of Your Earnings",
      description:
        "Built for electricians, contractors, engineers, designers, consultants, and educators looking for serious clients without chasing payments or losing earnings to cuts.",
      p1: "Full 100% payouts — receive every rupee of every approved milestone payout",
      p2: "Browse live local and pan-India remote requirements matching your skills",
      p3: "Milestone escrow ensures client funds are secured before work begins",
      p4: "Build credibility with KYC verification, portfolio history, and client reviews",
    },
  },
];

const SECTORS = [
  {
    id: "residential",
    icon: "home",
    defaults: {
      title: "Residential",
      description: "Electricians, plumbers, cleaners, painters, carpenters, tutors and home care.",
    },
  },
  {
    id: "commercial",
    icon: "building",
    defaults: {
      title: "Commercial",
      description: "Office fit-outs, facility upkeep, photography, marketing, accounting and legal help.",
    },
  },
  {
    id: "industrial",
    icon: "factory",
    defaults: {
      title: "Industrial",
      description: "Machinery maintenance, industrial wiring, welding, safety audits and logistics.",
    },
  },
  {
    id: "healthcare",
    icon: "heart",
    defaults: {
      title: "Health Care",
      description: "Nurses, caregivers, physiotherapists, therapists, medical technicians and wellness support.",
    },
  },
  {
    id: "personal",
    icon: "sparkles",
    defaults: {
      title: "Personal Care & Home Services",
      description: "Salon and grooming, spa and massage, beauty, fitness trainers, laundry and home help.",
    },
  },
  {
    id: "education",
    icon: "graduation",
    defaults: {
      title: "Education",
      description: "Tutors, coaches, language teachers, test prep, skill training and online courses.",
    },
  },
];

const SHARED_STEPS = [
  {
    id: "step-1",
    defaults: {
      title: "Register Your Role",
      description:
        "Sign up in minutes as a Client to hire specialists, or as a Professional to offer your services and receive matching work.",
    },
  },
  {
    id: "step-2",
    defaults: {
      title: "Connect & Agree on Scope",
      description:
        "Clients post job requirements and compare quotes; professionals submit clear proposals with timeline and milestone pricing.",
    },
  },
  {
    id: "step-3",
    defaults: {
      title: "Protected Milestone Escrow",
      description:
        "Agreed milestone funds stay safely protected while work is completed and discussed directly in the project workspace.",
    },
  },
  {
    id: "step-4",
    defaults: {
      title: "Approve & 100% Payout",
      description:
        "Once the client approves deliverables, the professional receives 100% full milestone payout directly.",
    },
  },
];

const TRUST_FEATURES = [
  {
    id: "kyc",
    icon: "shield",
    defaults: {
      title: "Verified KYC Identity",
      description:
        "Strict identity and credential verification helps clients hire with confidence and helps genuine professionals stand out.",
    },
  },
  {
    id: "escrow",
    icon: "lock",
    defaults: {
      title: "100% Milestone Escrow",
      description:
        "Payments stay secured in escrow until agreed deliverables are inspected and approved, protecting both client and professional.",
    },
  },
  {
    id: "zero-commission",
    icon: "wallet",
    defaults: {
      title: "Zero Commission Payouts",
      description:
        "Clients pay purely the agreed project price and professionals keep 100% of every earned milestone.",
    },
  },
  {
    id: "coverage",
    icon: "map",
    defaults: {
      title: "Nearby & Pan-India Remote",
      description:
        "Find trusted technicians right in your city or collaborate remotely with specialists across India.",
    },
  },
  {
    id: "chat",
    icon: "message",
    defaults: {
      title: "Direct Workspace Chat",
      description:
        "Keep all project scope discussions, files, quotes, and milestone updates neatly organized in one place.",
    },
  },
  {
    id: "speed",
    icon: "clock",
    defaults: {
      title: "Faster Hiring & Bidding",
      description:
        "Clear requirement forms and structured quotes eliminate back-and-forth delays so projects start on schedule.",
    },
  },
];

function SectorIcon({ name, className }: { name: string; className?: string }) {
  switch (name) {
    case "building":
      return <Building2 className={className} />;
    case "factory":
      return <Factory className={className} />;
    case "heart":
      return <HeartPulse className={className} />;
    case "sparkles":
      return <Sparkles className={className} />;
    case "graduation":
      return <GraduationCap className={className} />;
    default:
      return <Home className={className} />;
  }
}

function TrustIcon({ name, className }: { name: string; className?: string }) {
  switch (name) {
    case "lock":
      return <Lock className={className} />;
    case "wallet":
      return <Wallet className={className} />;
    case "map":
      return <MapPin className={className} />;
    case "message":
      return <MessageCircle className={className} />;
    case "clock":
      return <Clock className={className} />;
    default:
      return <ShieldCheck className={className} />;
  }
}

/**
 * Neutral pre-login landing page displayed at `/` before the visitor's role
 * (`CLIENT` or `PROFESSIONAL`) is known. Presents platform information for both
 * sides alongside `Log in` and `Register` entry points, with full Admin CMS editing support.
 */
export default function GuestHome({
  cmsMode = false,
  pageTexts,
  onTextChange,
}: {
  cmsMode?: boolean;
  pageTexts?: PageTextsMap;
  onTextChange?: (id: string, value: string) => void;
}) {
  return (
    <CmsPageProvider cmsMode={cmsMode} pageTexts={pageTexts} onTextChange={onTextChange}>
      <div className="min-h-screen bg-slate-50 text-slate-900 antialiased flex flex-col">
        <main className="flex-grow">
          {/* ================= 1. NEUTRAL HERO + LOG IN / REGISTER SHOWCASE ================= */}
          <section className="gradient-hero border-b border-slate-200/60">
            <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:py-20 sm:px-6 lg:grid-cols-2 lg:px-8">
              <div>
                <p className="inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/90 px-3.5 py-1 text-xs font-semibold text-slate-700 shadow-xs backdrop-blur-xs">
                  <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                  <CmsText
                    id="hero.label"
                    defaultText="Verified Marketplace · Clients & Professionals"
                  />
                </p>

                <h1 className="mt-5 max-w-3xl font-display text-4xl font-extrabold tracking-tight text-slate-900 md:text-5xl sm:leading-[1.15]">
                  <CmsText
                    id="hero.title"
                    defaultText="One trusted marketplace for clients and skilled professionals."
                  />
                </h1>

                <p className="mt-5 max-w-2xl text-base text-slate-600 sm:text-lg leading-relaxed">
                  <CmsText
                    id="hero.description"
                    defaultText="Hire vetted specialists for home, commercial, or industrial work — or grow your service business with serious client projects, milestone escrow safety, and 100% full payouts."
                  />
                </p>

                {/* Quick Highlights Under Copy */}
                <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 font-medium">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <CmsText id="hero.pill1" defaultText="Verified Identity" />
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                    <CmsText id="hero.pill2" defaultText="100% Escrow Protection" />
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                    <CmsText id="hero.pill3" defaultText="Zero Commission for Professionals" />
                  </span>
                </div>
              </div>

              {/* Official Website Showcase Card with Log in & Register */}
              <div className="mx-auto w-full max-w-md lg:max-w-lg">
                <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-7 sm:p-9 shadow-xl transition-all duration-300 hover:-translate-y-0.5 hover:shadow-2xl">
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -top-20 -right-20 h-52 w-52 rounded-full bg-blue-100/60 blur-3xl"
                  />
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -bottom-20 -left-20 h-52 w-52 rounded-full bg-amber-100/50 blur-3xl"
                  />

                  <div className="relative flex flex-col items-center text-center space-y-5">
                    <div className="relative grid h-24 w-24 place-items-center rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-md transition-transform duration-200 hover:scale-105">
                      <Image
                        src="/logo.png"
                        alt="Klick-Pro Official Website Logo"
                        width={96}
                        height={96}
                        className="h-full w-full object-contain"
                        priority
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-blue-700">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        <CmsText id="showcase.badge" defaultText="Verified Service Marketplace" />
                      </div>
                      <h2 className="font-display text-2xl font-extrabold text-slate-900 tracking-tight">
                        <CmsText id="showcase.title" defaultText="Klick-Pro" />
                      </h2>
                      <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                        <CmsText
                          id="showcase.desc"
                          defaultText="Log in to your workspace or register as a Client or Professional to unlock your personalized dashboard."
                        />
                      </p>
                    </div>

                    {/* Quick Highlight Row for Both Sides */}
                    <div className="grid w-full grid-cols-1 gap-2.5 pt-2 min-[400px]:grid-cols-3">
                      <div className="rounded-xl bg-slate-50 p-3 text-left border border-slate-100 transition duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:bg-white hover:shadow-sm">
                        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                          <CmsText id="showcase.m1.label" defaultText="Security" />
                        </p>
                        <p className="mt-0.5 text-xs font-bold text-slate-900">
                          <CmsText id="showcase.m1.val" defaultText="100% Escrow" />
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-3 text-left border border-slate-100 transition duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:bg-white hover:shadow-sm">
                        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                          <CmsText id="showcase.m2.label" defaultText="For Clients" />
                        </p>
                        <p className="mt-0.5 text-xs font-bold text-emerald-600">
                          <CmsText id="showcase.m2.val" defaultText="₹0 To Post" />
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-3 text-left border border-slate-100 transition duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:bg-white hover:shadow-sm">
                        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                          <CmsText id="showcase.m3.label" defaultText="For Pros" />
                        </p>
                        <p className="mt-0.5 text-xs font-bold text-slate-900">
                          <CmsText id="showcase.m3.val" defaultText="100% Payout" />
                        </p>
                      </div>
                    </div>

                    {/* Log in & Register Entry Point */}
                    <div className={cmsMode ? "mt-5 w-full pointer-events-none" : "mt-5 w-full"}>
                      <GuestAuthActions size="md" fullWidth className="w-full" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ================= 2. FOR CLIENTS & FOR PROFESSIONALS OVERVIEW ================= */}
          <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                <CmsText id="roles.eyebrow" defaultText="Built for Both Sides of Work" />
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
                <CmsText id="roles.title" defaultText="Whether You Are Hiring or Offering Services" />
              </h2>
              <p className="mx-auto mt-3 max-w-2xl text-slate-500 text-sm sm:text-base">
                <CmsText
                  id="roles.desc"
                  defaultText="Choose your path when you register — Klick-Pro tailors your workspace, tools, and alerts based on your role."
                />
              </p>
            </div>

            <CmsBoxGroup
              groupId="roleCards"
              templates={ROLE_OVERVIEW_CARDS}
              gridClassName="mt-12 grid gap-8 md:grid-cols-2"
              renderItem={(tpl) => {
                const Icon = tpl.icon === "userCheck" ? UserCheck : Briefcase;
                return (
                  <article className="group rounded-3xl border border-slate-200/90 bg-white p-8 shadow-soft transition duration-200 hover:-translate-y-1 hover:border-blue-300 hover:shadow-lg flex flex-col justify-between h-full">
                    <div>
                      <div className="flex items-center justify-between gap-4">
                        <span className={`inline-flex rounded-lg px-3 py-1 text-xs font-bold ${tpl.badgeClass}`}>
                          <CmsText id="badge" defaultText={tpl.defaults.badge} />
                        </span>
                        <span
                          className={`grid h-12 w-12 place-items-center rounded-xl transition duration-200 group-hover:scale-105 ${tpl.accentIconBg}`}
                        >
                          <Icon className="h-6 w-6" />
                        </span>
                      </div>

                      <h3 className="mt-5 font-display text-2xl font-bold text-slate-900 transition-colors group-hover:text-blue-700">
                        <CmsText id="title" defaultText={tpl.defaults.title} />
                      </h3>
                      <p className="mt-3 text-sm text-slate-500 leading-relaxed">
                        <CmsText id="description" defaultText={tpl.defaults.description} />
                      </p>

                      <ul className="mt-6 space-y-3 border-t border-slate-100 pt-5">
                        <li className="flex items-start gap-2.5 text-sm text-slate-700">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <CmsText id="p1" defaultText={tpl.defaults.p1} />
                        </li>
                        <li className="flex items-start gap-2.5 text-sm text-slate-700">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <CmsText id="p2" defaultText={tpl.defaults.p2} />
                        </li>
                        <li className="flex items-start gap-2.5 text-sm text-slate-700">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <CmsText id="p3" defaultText={tpl.defaults.p3} />
                        </li>
                        <li className="flex items-start gap-2.5 text-sm text-slate-700">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <CmsText id="p4" defaultText={tpl.defaults.p4} />
                        </li>
                      </ul>
                    </div>
                  </article>
                );
              }}
            />
          </section>

          {/* ================= 3. HOW BOTH CONNECT TOGETHER ================= */}
          <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                <CmsText id="steps.eyebrow" defaultText="How Klick-Pro Works" />
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
                <CmsText id="steps.title" defaultText="From First Inquiry to Completed Milestone" />
              </h2>
              <p className="mx-auto mt-3 max-w-2xl text-slate-500 text-sm sm:text-base">
                <CmsText
                  id="steps.desc"
                  defaultText="A transparent, structured workflow that keeps expectations clear for both clients and professionals."
                />
              </p>
            </div>

            <CmsBoxGroup
              groupId="sharedSteps"
              templates={SHARED_STEPS}
              gridClassName="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4"
              renderItem={(tpl, { index }) => (
                <div className="group rounded-2xl border border-slate-200/80 bg-white p-7 shadow-soft transition duration-200 hover:-translate-y-1 hover:border-blue-300 hover:shadow-lg h-full">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 font-display text-sm font-extrabold text-blue-600 transition duration-200 group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-4 font-display text-lg font-bold text-slate-900 transition-colors group-hover:text-blue-700">
                    <CmsText id="title" defaultText={tpl.defaults.title} />
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    <CmsText id="description" defaultText={tpl.defaults.description} />
                  </p>
                </div>
              )}
            />
          </section>

          {/* ================= 4. 6 MASTER SERVICE CATEGORIES ================= */}
          <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                <CmsText id="sectors.eyebrow" defaultText="Service Sectors" />
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
                <CmsText id="sectors.title" defaultText="Six Major Sectors Supported Across India" />
              </h2>
              <p className="mx-auto mt-3 max-w-2xl text-slate-500 text-sm sm:text-base">
                <CmsText
                  id="sectors.desc"
                  defaultText="Verified talent and active project requirements across residential, business, industrial, healthcare, personal, and education categories."
                />
              </p>
            </div>

            <CmsBoxGroup
              groupId="sectorCards"
              templates={SECTORS}
              gridClassName="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3"
              renderItem={(tpl) => (
                <div className="group rounded-2xl border border-slate-200/80 bg-white p-7 shadow-soft transition duration-200 hover:-translate-y-1 hover:border-blue-300 hover:shadow-lg h-full">
                  <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition duration-200 group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white">
                    <SectorIcon name={tpl.icon} className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-slate-900 transition-colors group-hover:text-blue-700">
                    <CmsText id="title" defaultText={tpl.defaults.title} />
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    <CmsText id="description" defaultText={tpl.defaults.description} />
                  </p>
                </div>
              )}
            />
          </section>

          {/* ================= 5. WHY CLIENTS & PROS CHOOSE KLICK-PRO ================= */}
          <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                <CmsText id="trust.eyebrow" defaultText="Platform Standards" />
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
                <CmsText id="trust.title" defaultText="Designed for Safe Hiring & Fair Payouts" />
              </h2>
            </div>

            <CmsBoxGroup
              groupId="trustCards"
              templates={TRUST_FEATURES}
              gridClassName="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-3"
              renderItem={(tpl) => (
                <div className="group rounded-2xl border border-slate-200/80 bg-white p-8 shadow-soft transition duration-200 hover:-translate-y-1 hover:border-blue-300 hover:shadow-lg h-full">
                  <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition duration-200 group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white">
                    <TrustIcon name={tpl.icon} className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-slate-900 transition-colors group-hover:text-blue-700">
                    <CmsText id="title" defaultText={tpl.defaults.title} />
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    <CmsText id="description" defaultText={tpl.defaults.description} />
                  </p>
                </div>
              )}
            />

            {/* Neutral Bottom Access Note */}
            <div className="group mt-14 rounded-3xl border border-slate-200/90 bg-white p-8 sm:p-10 text-center shadow-soft transition duration-200 hover:-translate-y-1 hover:border-blue-300 hover:shadow-lg">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 transition duration-200 group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white">
                <Users className="h-6 w-6" />
              </div>
              <h3 className="mt-4 font-display text-2xl font-bold text-slate-900 transition-colors group-hover:text-blue-700">
                <CmsText id="bottom.title" defaultText="Ready to Join Klick-Pro?" />
              </h3>
              <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500 leading-relaxed">
                <CmsText
                  id="bottom.desc"
                  defaultText="Sign in or register above as a Client or a Professional — you will automatically land on your dedicated workspace home once logged in."
                />
              </p>
              <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-medium text-slate-600">
                <BadgeCheck className="h-4 w-4 text-emerald-600" />
                <CmsText
                  id="bottom.badge"
                  defaultText="Clients open Client Home · Professionals open Professional Home"
                />
              </div>
            </div>
          </section>
        </main>
      </div>
    </CmsPageProvider>
  );
}
