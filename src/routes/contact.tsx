"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  CmsBoxGroup,
  CmsPageProvider,
  CmsText,
  useCmsField,
  useCmsTextValue,
  type CmsBoxTemplate,
  type PageTextsMap,
} from "@/components/cms/CmsText";
import {
  Sparkles,
  Briefcase,
  UserPlus,
  Wallet,
  Mail,
  Phone,
  Clock,
  HelpCircle,
  ShieldCheck,
  Send,
  MessageCircle,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Building2,
  MapPin,
  FileText,
  Copy,
  Check,
} from "lucide-react";

const CONTACT_TOPICS = [
  {
    legacyPrefix: "topic1",
    topicValue: "Post a Job",
    icon: "briefcase" as const,
    defaults: {
      title: "Post a Job",
      desc: "Tell us what you need done and get help crafting your requirements.",
    },
  },
  {
    legacyPrefix: "topic2",
    topicValue: "Join as Professional",
    icon: "userPlus" as const,
    defaults: {
      title: "Join as Professional",
      desc: "List your skills, get verified, and learn how to win quality contracts.",
    },
  },
  {
    legacyPrefix: "topic3",
    topicValue: "Payments",
    icon: "wallet" as const,
    defaults: {
      title: "Payments & Escrow",
      desc: "Assistance with milestone escrow, invoices, receipts, and offline settlement.",
    },
  },
];

const CONTACT_SIDEBAR = [
  {
    kind: "email" as const,
    legacyPrefix: "side.email",
    defaults: {
      title: "Email Support",
      desc: "For account, project, or payment inquiries, email our support team directly.",
      addr: "support@klick-pro.com",
    },
  },
  {
    kind: "phone" as const,
    legacyPrefix: "side.phone",
    defaults: {
      title: "Support Hours",
      desc: "Our support team responds to priority project, escrow, and verification inquiries Mon – Sat, 9:00 AM – 7:00 PM IST.",
      num: "Submit a Support Request",
    },
  },
  {
    kind: "steps" as const,
    legacyPrefix: "side.next",
    defaults: {
      title: "What Happens Next",
      step1: "We log your request and route it to the appropriate specialist.",
      step2: "Our team investigates and replies within 24 hours.",
      step3: "We follow up until your case is completely resolved.",
    },
  },
  {
    kind: "faq" as const,
    legacyPrefix: "side.faq",
    defaults: {
      title: "Need an Instant Answer?",
      desc: "Common questions about hiring, verification, and escrow are answered in our FAQ.",
      link: "Visit the FAQ Center",
    },
  },
  {
    kind: "safe" as const,
    legacyPrefix: "side.safe",
    defaults: {
      title: "Confidential & Secure",
      desc: "Your inquiry and transaction details are handled confidentially by authorized staff.",
    },
  },
  {
    kind: "custom" as const,
    optional: true,
    legacyPrefix: "side.custom",
    defaults: {
      title: "Custom Information Box",
      subtitle: "Reference No.",
      desc: "Click here to edit details or add a multi-line notice.",
      note: "Additional Information",
      icon: "building",
      variant: "structured",
    },
  },
] satisfies (CmsBoxTemplate & { kind: string })[];

const CUSTOM_CARD_ICONS = [
  { id: "building", label: "Office", Icon: Building2 },
  { id: "pin", label: "Location", Icon: MapPin },
  { id: "shield", label: "Verified", Icon: ShieldCheck },
  { id: "mail", label: "Mail", Icon: Mail },
  { id: "phone", label: "Phone", Icon: Phone },
  { id: "doc", label: "Document", Icon: FileText },
] as const;

const CUSTOM_CARD_VARIANTS = [
  { id: "navy", label: "Dark Ink" },
  { id: "structured", label: "Structured" },
  { id: "accent", label: "Cobalt" },
  { id: "clean", label: "Clean" },
] as const;

function CustomSidebarCard({
  defaults,
  cmsMode,
}: {
  defaults: {
    title?: string;
    subtitle?: string;
    desc?: string;
    note?: string;
    icon?: string;
    variant?: string;
  };
  cmsMode: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const subtitleVal = useCmsTextValue("subtitle", defaults.subtitle ?? "");
  const noteVal = useCmsTextValue("note", defaults.note ?? "");
  const [iconId, setIconId] = useCmsField("icon", defaults.icon ?? "building");
  const [variantId, setVariantId] = useCmsField("variant", defaults.variant ?? "structured");

  const showSubtitle = cmsMode || subtitleVal.trim().length > 0;
  const showNote = cmsMode || noteVal.trim().length > 0;
  const activeIcon =
    CUSTOM_CARD_ICONS.find((entry) => entry.id === iconId) ?? CUSTOM_CARD_ICONS[0];
  const IconComp = activeIcon.Icon;
  const variant = CUSTOM_CARD_VARIANTS.some((v) => v.id === variantId)
    ? variantId
    : "structured";

  const isNavy = variant === "navy";
  const isCobalt = variant === "accent";
  const isClean = variant === "clean";

  const handleCopySubtitle = () => {
    const raw = subtitleVal.trim();
    if (!raw || typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(raw).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const cardSurfaceClass = isNavy
    ? "border-[#16306b] bg-[#0b1f4d] text-white shadow-md hover:border-blue-400/50 hover:shadow-xl"
    : isCobalt
      ? "border-blue-200/90 bg-blue-50/45 text-slate-900 shadow-sm hover:border-brand/50 hover:shadow-lg"
      : "border-slate-200/90 bg-white text-slate-900 shadow-sm hover:border-brand/45 hover:shadow-lg";

  const headerBorderClass = isNavy
    ? "border-white/10"
    : isCobalt
      ? "border-blue-200/70"
      : "border-slate-100";

  const iconBoxClass = isNavy
    ? "bg-white/10 text-blue-200 group-hover:bg-blue-500 group-hover:text-white"
    : "bg-blue-50 text-brand group-hover:bg-brand group-hover:text-white";

  const titleColorClass = isNavy
    ? "text-white group-hover:text-blue-200"
    : "text-[#0b1f4d] group-hover:text-brand";

  const chipClass = isNavy
    ? "border-white/15 bg-white/10 text-blue-100"
    : isCobalt
      ? "border-blue-200 bg-white text-brand"
      : "border-slate-200 bg-slate-50 text-[#0b1f4d]";

  const panelClass = isNavy
    ? "border-white/10 bg-white/[0.06] text-slate-100"
    : isCobalt
      ? "border-blue-100 bg-white text-slate-700"
      : "border-slate-200/70 bg-slate-50/80 text-slate-700";

  const noteClass = isNavy ? "text-slate-300" : "text-slate-500";

  return (
    <div
      className={`group rounded-2xl border p-6 transition duration-200 hover:-translate-y-1 ${cardSurfaceClass}`}
    >
      {/* Header Row */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 ${
          isClean ? "" : `border-b pb-4 ${headerBorderClass}`
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl transition duration-200 group-hover:scale-105 ${iconBoxClass}`}
          >
            <IconComp className="h-5 w-5" />
          </div>
          <h2 className={`font-display text-lg font-semibold transition-colors ${titleColorClass}`}>
            <CmsText id="title" defaultText={defaults.title ?? "Custom Information Box"} />
          </h2>
        </div>

        {showSubtitle && (
          <div
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 ${chipClass}`}
          >
            <span className="font-mono text-xs font-medium tabular-nums">
              <CmsText id="subtitle" defaultText={defaults.subtitle ?? ""} />
            </span>
            {!cmsMode && (
              <button
                type="button"
                onClick={handleCopySubtitle}
                title="Copy"
                className={`inline-flex items-center transition-colors cursor-pointer ${
                  isNavy ? "text-blue-200 hover:text-white" : "text-slate-400 hover:text-brand"
                }`}
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Content / Details Area */}
      <div
        className={
          isClean
            ? `mt-3 text-sm leading-6 ${isNavy ? "text-slate-200" : "text-slate-600"}`
            : `mt-4 rounded-xl border p-4 text-sm leading-6 font-medium ${panelClass}`
        }
      >
        <CmsText
          id="desc"
          multiline
          defaultText={
            defaults.desc ?? "Click here to edit details or add a multi-line notice."
          }
        />
      </div>

      {/* Footer Note */}
      {showNote && (
        <div className={`mt-4 flex items-center justify-between gap-2 text-xs ${noteClass}`}>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${isNavy ? "bg-emerald-400" : "bg-brand"}`}
            />
            <CmsText id="note" defaultText={defaults.note ?? ""} />
          </span>
        </div>
      )}

      {/* CMS-Only Box Style & Icon Controls */}
      {cmsMode && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-3 text-[11px] ${
            isNavy ? "border-white/15 text-slate-200" : "border-slate-200/80 text-slate-600"
          }`}
        >
          <span className="font-semibold opacity-75">Style:</span>
          <div className="flex flex-wrap items-center gap-1">
            {CUSTOM_CARD_VARIANTS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setVariantId(opt.id)}
                className={`rounded-md px-2 py-0.5 font-semibold transition cursor-pointer ${
                  variant === opt.id
                    ? "bg-brand text-white"
                    : isNavy
                      ? "bg-white/10 text-slate-200 hover:bg-white/20"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <span className="font-semibold opacity-75">Icon:</span>
          <div className="flex flex-wrap items-center gap-1">
            {CUSTOM_CARD_ICONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setIconId(opt.id)}
                className={`rounded-md px-2 py-0.5 font-semibold transition cursor-pointer ${
                  activeIcon.id === opt.id
                    ? "bg-brand text-white"
                    : isNavy
                      ? "bg-white/10 text-slate-200 hover:bg-white/20"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function renderSidebarCard(tpl: (typeof CONTACT_SIDEBAR)[number], cmsMode: boolean) {
  if (tpl.kind === "email") {
    return (
      <div className="group rounded-2xl border border-slate-200/90 bg-white p-7 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-brand/50 hover:shadow-lg">
        <div className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-brand transition duration-200 group-hover:scale-105 group-hover:bg-brand group-hover:text-white">
          <Mail className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-lg font-bold text-[#0b1f4d] transition-colors group-hover:text-brand">
          <CmsText id="title" defaultText={tpl.defaults.title} />
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          <CmsText id="desc" defaultText={tpl.defaults.desc} />
        </p>
        <a
          href="mailto:support@klick-pro.com"
          className="mt-4 inline-block text-sm font-bold text-brand hover:underline"
        >
          <CmsText id="addr" defaultText={tpl.defaults.addr!} />
        </a>
      </div>
    );
  }
  if (tpl.kind === "phone") {
    return (
      <div className="group rounded-2xl border border-slate-200/90 bg-white p-7 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-brand/50 hover:shadow-lg">
        <div className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-brand transition duration-200 group-hover:scale-105 group-hover:bg-brand group-hover:text-white">
          <Phone className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-lg font-bold text-[#0b1f4d] transition-colors group-hover:text-brand">
          <CmsText id="title" defaultText={tpl.defaults.title} />
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          <CmsText id="desc" defaultText={tpl.defaults.desc} />
        </p>
        <a
          href="mailto:support@klick-pro.com"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-brand hover:underline"
        >
          <Mail className="h-4 w-4" />{" "}
          <CmsText id="num" defaultText={tpl.defaults.num!} />
        </a>
      </div>
    );
  }
  if (tpl.kind === "steps") {
    return (
      <div className="group rounded-2xl border border-slate-200/90 bg-white p-7 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-brand/50 hover:shadow-lg">
        <div className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-brand transition duration-200 group-hover:scale-105 group-hover:bg-brand group-hover:text-white">
          <Clock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-lg font-bold text-[#0b1f4d] transition-colors group-hover:text-brand">
          <CmsText id="title" defaultText={tpl.defaults.title} />
        </h2>
        <ol className="mt-3 space-y-3 text-sm text-slate-500">
          <li className="flex gap-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-brand">
              1
            </span>
            <CmsText id="step1" defaultText={tpl.defaults.step1!} />
          </li>
          <li className="flex gap-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-brand">
              2
            </span>
            <CmsText id="step2" defaultText={tpl.defaults.step2!} />
          </li>
          <li className="flex gap-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-brand">
              3
            </span>
            <CmsText id="step3" defaultText={tpl.defaults.step3!} />
          </li>
        </ol>
      </div>
    );
  }
  if (tpl.kind === "faq") {
    return (
      <div className="group rounded-2xl border border-slate-200/90 bg-white p-7 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-brand/50 hover:shadow-lg">
        <div className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-brand transition duration-200 group-hover:scale-105 group-hover:bg-brand group-hover:text-white">
          <HelpCircle className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-lg font-bold text-[#0b1f4d] transition-colors group-hover:text-brand">
          <CmsText id="title" defaultText={tpl.defaults.title} />
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          <CmsText id="desc" defaultText={tpl.defaults.desc} />
        </p>
        <Link
          href="/faq"
          className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-brand transition-colors hover:text-brand-hover"
        >
          <CmsText id="link" defaultText={tpl.defaults.link!} />{" "}
          <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
        </Link>
      </div>
    );
  }
  if (tpl.kind === "custom") {
    return <CustomSidebarCard defaults={tpl.defaults} cmsMode={cmsMode} />;
  }
  return (
    <div className="group rounded-2xl border border-slate-200/90 bg-white p-7 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-brand/50 hover:shadow-lg">
      <div className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-brand transition duration-200 group-hover:scale-105 group-hover:bg-brand group-hover:text-white">
        <ShieldCheck className="h-6 w-6" />
      </div>
      <h2 className="mt-4 font-display text-lg font-bold text-[#0b1f4d] transition-colors group-hover:text-brand">
        <CmsText id="title" defaultText={tpl.defaults.title} />
      </h2>
      <p className="mt-2 text-sm leading-6 text-slate-500">
        <CmsText id="desc" defaultText={tpl.defaults.desc} />
      </p>
    </div>
  );
}

function ContactSectionContent({
  cmsMode,
  topic,
  setTopic,
  role,
  setRole,
  name,
  setName,
  email,
  setEmail,
  phone,
  setPhone,
  subject,
  setSubject,
  message,
  setMessage,
  loading,
  success,
  errorMsg,
  handleSubmit,
  pageTexts,
  onTextChange,
}: {
  cmsMode: boolean;
  topic: string;
  setTopic: (v: string) => void;
  role: string;
  setRole: (v: string) => void;
  name: string;
  setName: (v: string) => void;
  email: string;
  setEmail: (v: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  subject: string;
  setSubject: (v: string) => void;
  message: string;
  setMessage: (v: string) => void;
  loading: boolean;
  success: boolean;
  errorMsg: string | null;
  handleSubmit: (e: FormEvent) => Promise<void>;
  pageTexts?: PageTextsMap;
  onTextChange?: (id: string, value: string) => void;
}) {
  const formColumn = pageTexts?.["__contact.formColumn"] === "left" ? "left" : "right";
  const formOrder = pageTexts?.["__contact.formOrder"] === "bottom" ? "bottom" : "top";

  const formCard = (
    <form
      onSubmit={handleSubmit}
      className={`relative h-fit rounded-3xl border bg-white p-8 shadow-sm sm:p-10 ${
        cmsMode ? "border-blue-300 hover:ring-2 hover:ring-blue-400/70" : "border-slate-200/90"
      }`}
    >
      {cmsMode && (
        <div
          data-cms-toolbar="true"
          className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs"
        >
          <span className="font-semibold text-blue-900">
            Message Form Box · Click any heading, label, or button text to edit
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                onTextChange?.("__contact.formOrder", formOrder === "top" ? "bottom" : "top")
              }
              className="font-bold text-blue-700 hover:underline cursor-pointer"
            >
              {formOrder === "top" ? "↓ Move Below Boxes" : "↑ Move Above Boxes"}
            </button>
            <button
              type="button"
              onClick={() =>
                onTextChange?.(
                  "__contact.formColumn",
                  formColumn === "right" ? "left" : "right",
                )
              }
              className="font-bold text-indigo-700 hover:underline cursor-pointer"
            >
              {formColumn === "right" ? "← Move Left" : "Move Right →"}
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-brand">
          <MessageCircle className="h-5 w-5" />
        </div>
        <h2 className="font-display text-2xl font-bold text-[#0b1f4d]">
          <CmsText id="form.title" defaultText="Send Us a Message" />
        </h2>
      </div>

      {success && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div>
            <p className="font-bold text-sm">Thank You for Reaching Out!</p>
            <p className="mt-1 text-xs text-emerald-700">
              Your inquiry has been received. A support specialist will review your request and get
              back to you shortly.
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="font-bold text-sm">Submission Error</p>
            <p className="mt-1 text-xs text-rose-700">{errorMsg}</p>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            <CmsText id="form.nameLabel" defaultText="Your Full Name" />
          </label>
          <input
            required
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Jane Doe"
            className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            <CmsText id="form.emailLabel" defaultText="Email Address" />
          </label>
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="jane@example.com"
            className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
          />
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            <CmsText id="form.phoneLabel" defaultText="Phone (Optional)" />
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
            className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            <CmsText id="form.roleLabel" defaultText="I Am A" />
          </label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
          >
            <option>Client looking to hire</option>
            <option>Professional offering services</option>
            <option>Business / enterprise</option>
            <option>Other</option>
          </select>
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            <CmsText id="form.topicLabel" defaultText="Topic" />
          </label>
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
          >
            <option>General Question</option>
            <option>Post a Job</option>
            <option>Join as Professional</option>
            <option>Payments</option>
            <option>Dispute or Report</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            <CmsText id="form.subjectLabel" defaultText="Subject" />
          </label>
          <input
            required
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Summary of your inquiry"
            className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
          />
        </div>
      </div>

      <div className="mt-4">
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
          <CmsText id="form.messageLabel" defaultText="Message" />
        </label>
        <textarea
          required
          rows={5}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Please describe your project, inquiry, or question in detail..."
          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-sm text-slate-900 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cta py-3.5 text-sm font-bold text-cta-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-cta/90 hover:shadow-md active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Sending Message...
          </>
        ) : (
          <>
            <Send className="h-4 w-4" />
            <CmsText id="form.submit" defaultText="Send Message" />
          </>
        )}
      </button>
    </form>
  );

  const leftCards = (
    <CmsBoxGroup
      groupId="sidebarCards"
      templates={CONTACT_SIDEBAR}
      supportsColumnPlacement
      columnFilter="left"
      allowAddTemplateIdx={CONTACT_SIDEBAR.length - 1}
      addBoxLabel="Add Custom Box Here"
      gridClassName="space-y-6"
      emptyCmsPlaceholder="Left column is empty — select any box on the right and click 'Move Left' or add a new box below."
      renderItem={(tpl) => renderSidebarCard(tpl, cmsMode)}
    />
  );

  const rightCards = (
    <CmsBoxGroup
      groupId="sidebarCards"
      templates={CONTACT_SIDEBAR}
      supportsColumnPlacement
      columnFilter="right"
      allowAddTemplateIdx={CONTACT_SIDEBAR.length - 1}
      addBoxLabel="Add Custom Box Here"
      gridClassName="space-y-6"
      emptyCmsPlaceholder="Right side box area — select any box on the left and click 'Move Right →', or add a new box below."
      renderItem={(tpl) => renderSidebarCard(tpl, cmsMode)}
    />
  );

  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="grid items-start gap-8 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="space-y-6">
          {formColumn === "left" && formOrder === "top" ? formCard : null}
          {leftCards}
          {formColumn === "left" && formOrder === "bottom" ? formCard : null}
        </div>
        <div className="space-y-6">
          {formColumn === "right" && formOrder === "top" ? formCard : null}
          {rightCards}
          {formColumn === "right" && formOrder === "bottom" ? formCard : null}
        </div>
      </div>
    </section>
  );
}

export default function Contact({
  cmsMode = false,
  pageTexts,
  onTextChange,
}: {
  cmsMode?: boolean;
  pageTexts?: PageTextsMap;
  onTextChange?: (id: string, value: string) => void;
} = {}) {
  const [topic, setTopic] = useState("General Question");
  const [role, setRole] = useState("Client looking to hire");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (cmsMode) return;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          const u = data.user;
          const fullName = [u.firstName, u.lastName].filter(Boolean).join(" ");
          if (fullName) setName(fullName);
          if (u.email) setEmail(u.email);
          if (u.role === "CLIENT") setRole("Client looking to hire");
          else if (u.role === "PROFESSIONAL") setRole("Professional offering services");
        }
      })
      .catch(() => {});
  }, [cmsMode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (cmsMode) return;
    setLoading(true);
    setErrorMsg(null);
    setSuccess(false);

    try {
      const cleanSubject = subject.trim()
        ? subject.trim()
        : `Inquiry regarding ${topic} from ${name.trim()}`;

      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          role,
          topic,
          subject: cleanSubject,
          message: message.trim(),
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        throw new Error(data?.error || "Failed to submit inquiry. Please try again.");
      }

      setSuccess(true);
      setName("");
      setEmail("");
      setPhone("");
      setSubject("");
      setMessage("");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <CmsPageProvider cmsMode={cmsMode} pageTexts={pageTexts} onTextChange={onTextChange}>
      <div className="bg-slate-50 text-slate-900 antialiased selection:bg-blue-100 selection:text-[#1748b5]">
        {/* 1. HERO */}
        <section className="gradient-hero border-b border-slate-200/60">
          <div className="mx-auto max-w-4xl px-4 py-20 text-center sm:px-6">
            <p className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#1748b5]">
              <Sparkles className="h-3.5 w-3.5" />{" "}
              <CmsText id="hero.label" defaultText="Contact Klick-Pro" />
            </p>
            <h1 className="mt-4 font-display text-4xl font-bold tracking-tight text-[#0b1f4d] md:text-5xl">
              <CmsText id="hero.title" defaultText="How Can We Help You?" />
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-500 sm:text-lg">
              <CmsText
                id="hero.description"
                defaultText="Need a job done, looking to offer your services, or have a question about your account or payment? Our support and operations team is here to assist."
              />
            </p>
          </div>
        </section>

        {/* 2. TOPIC QUICK CHIPS */}
        <section className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 lg:px-8">
          <CmsBoxGroup
            groupId="topics"
            templates={CONTACT_TOPICS}
            gridClassName="grid gap-6 md:grid-cols-3"
            renderItem={(tpl) => {
              const Icon =
                tpl.icon === "userPlus" ? UserPlus : tpl.icon === "wallet" ? Wallet : Briefcase;
              const isSelected = topic === tpl.topicValue;
              return (
                <button
                  type="button"
                  onClick={() => setTopic(tpl.topicValue)}
                  className={`group rounded-2xl border p-6 text-left shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg ${
                    isSelected
                      ? "border-brand bg-white ring-2 ring-brand/20 shadow-md"
                      : "border-slate-200/90 bg-white hover:border-brand/60"
                  }`}
                >
                  <div className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-brand transition duration-200 group-hover:scale-105 group-hover:bg-brand group-hover:text-white">
                    <Icon className="h-6 w-6" />
                  </div>
                  <h2 className="mt-4 font-display text-lg font-bold text-[#0b1f4d] transition-colors group-hover:text-brand">
                    <CmsText id="title" defaultText={tpl.defaults.title} />
                  </h2>
                  <p className="mt-1 text-sm leading-6 text-slate-500">
                    <CmsText id="desc" defaultText={tpl.defaults.desc} />
                  </p>
                </button>
              );
            }}
          />
        </section>

        {/* 3. CONTACT FORM & SIDEBAR */}
        <ContactSectionContent
          cmsMode={cmsMode}
          topic={topic}
          setTopic={setTopic}
          role={role}
          setRole={setRole}
          name={name}
          setName={setName}
          email={email}
          setEmail={setEmail}
          phone={phone}
          setPhone={setPhone}
          subject={subject}
          setSubject={setSubject}
          message={message}
          setMessage={setMessage}
          loading={loading}
          success={success}
          errorMsg={errorMsg}
          handleSubmit={handleSubmit}
          pageTexts={pageTexts}
          onTextChange={onTextChange}
        />
      </div>
    </CmsPageProvider>
  );
}
