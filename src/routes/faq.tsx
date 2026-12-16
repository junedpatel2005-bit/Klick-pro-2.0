"use client";

import Link from "next/link";
import { useState, useMemo, useEffect } from "react";
import { CmsBoxGroup, CmsPageProvider, CmsText, type PageTextsMap } from "@/components/cms/CmsText";
import {
  Sparkles,
  Search,
  ChevronDown,
  Headset,
  Route,
  LayoutGrid,
  HelpCircle,
  ArrowRight,
} from "lucide-react";

const HELP_CARDS = [
  {
    legacyPrefix: "help.c1",
    href: "/contact",
    icon: "headset" as const,
    defaults: {
      title: "Contact Support",
      desc: "Talk to a member of our team about your account, milestone status, or dispute.",
      link: "Get in Touch",
    },
  },
  {
    legacyPrefix: "help.c2",
    href: "/how-it-works",
    icon: "route" as const,
    defaults: {
      title: "How It Works",
      desc: "See the complete end-to-end journey for clients and professionals.",
      link: "Explore Guide",
    },
  },
  {
    legacyPrefix: "help.c3",
    href: "/services",
    icon: "grid" as const,
    defaults: {
      title: "Browse Services",
      desc: "Explore hundreds of trade, technical, and digital categories across six sectors.",
      link: "View Catalog",
    },
  },
];

import { DEFAULT_FAQ_DATA } from "@/lib/default-faqs";

export type FAQItem = {
  id?: number;
  question: string;
  answer: string;
};

export type FAQCategory = {
  cat: string;
  items: FAQItem[];
};

export default function FAQ({
  initialData,
  cmsMode = false,
  pageTexts,
  onTextChange,
}: {
  initialData?: FAQCategory[];
  cmsMode?: boolean;
  pageTexts?: PageTextsMap;
  onTextChange?: (id: string, value: string) => void;
}) {
  const [categories, setCategories] = useState<FAQCategory[]>(
    initialData && initialData.length > 0 ? initialData : DEFAULT_FAQ_DATA,
  );
  const [activeCategory, setActiveCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [openItems, setOpenItems] = useState<Record<string, boolean>>({});

  // Sync client with database / admin updates
  useEffect(() => {
    if (cmsMode) return;
    let isMounted = true;
    fetch("/api/faq", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && Array.isArray(data?.categories) && data.categories.length > 0) {
          setCategories(data.categories);
        }
      })
      .catch(() => {
        // Fallback remains active
      });
    return () => {
      isMounted = false;
    };
  }, [cmsMode]);

  const toggleItem = (key: string) => {
    setOpenItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Dynamically compute category tabs from live database records
  const availableCategories = useMemo(() => {
    const unique = Array.from(new Set(categories.map((c) => c.cat).filter(Boolean)));
    return ["All", ...unique];
  }, [categories]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return categories
      .filter((group) => activeCategory === "All" || group.cat === activeCategory)
      .map((group) => {
        const filteredItems = group.items.filter(
          (item) =>
            !q ||
            item.question.toLowerCase().includes(q) ||
            item.answer.toLowerCase().includes(q),
        );
        return { ...group, items: filteredItems };
      })
      .filter((group) => group.items.length > 0);
  }, [categories, activeCategory, searchQuery]);

  const totalResults = filteredCategories.reduce(
    (acc, group) => acc + group.items.length,
    0,
  );

  return (
    <CmsPageProvider cmsMode={cmsMode} pageTexts={pageTexts} onTextChange={onTextChange}>
      <div className="bg-slate-50 text-slate-900 antialiased selection:bg-blue-100 selection:text-[#1748b5]">
        {/* 1. HERO */}
        <section className="gradient-hero border-b border-slate-200/60">
          <div className="mx-auto max-w-4xl px-4 py-20 text-center sm:px-6">
            <p className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#1748b5]">
              <HelpCircle className="h-3.5 w-3.5" />{" "}
              <CmsText id="hero.label" defaultText="Help Center" />
            </p>
            <h1 className="mt-4 font-display text-4xl font-bold tracking-tight text-[#0b1f4d] md:text-5xl">
              <CmsText id="hero.title" defaultText="Frequently Asked Questions" />
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-500 sm:text-lg">
              <CmsText
                id="hero.description"
                defaultText="Quick answers about hiring, working, payments and staying safe on Klick-Pro. Cannot find what you need? Our team is always one click away."
              />
            </p>
            <div className="relative mx-auto mt-8 max-w-xl">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search questions, e.g. escrow, cash, verification, milestone..."
                className="w-full rounded-xl border border-slate-300 bg-white py-3.5 pl-12 pr-4 text-sm shadow-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </div>
          </div>
        </section>

      {/* 2. CATEGORY TABS & FAQ ACCORDIONS */}
      <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-wrap justify-center gap-2">
          {availableCategories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`rounded-full border px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                activeCategory === cat
                  ? "border-cta bg-cta text-cta-foreground shadow-sm"
                  : "border-slate-300 bg-white text-slate-600 hover:border-cta hover:text-cta"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {totalResults === 0 ? (
          <div className="mt-12 rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 text-center shadow-sm">
            <HelpCircle className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-4 text-base font-semibold text-slate-800">No matching questions found</p>
            <p className="mt-2 text-sm text-slate-500">
              Try different keywords or contact our team directly for custom support.
            </p>
            <Link
              href="/contact"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-cta px-6 py-2.5 text-sm font-bold text-cta-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-cta/90 hover:shadow-md active:translate-y-0 active:scale-[0.98]"
            >
              Contact Support
            </Link>
          </div>
        ) : (
          <div className="mt-12 space-y-10">
            {filteredCategories.map((group) => (
              <div key={group.cat} className="space-y-4">
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-brand">
                  {group.cat}
                </h2>
                <div className="space-y-3">
                  {group.items.map((item, idx) => {
                    const itemKey = `${group.cat}-${item.id ?? idx}`;
                    const isOpen = Boolean(openItems[itemKey]);
                    return (
                      <article
                        key={itemKey}
                        className="rounded-2xl border border-slate-200/90 bg-white transition duration-200 hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-md"
                      >
                        <button
                          type="button"
                          onClick={() => toggleItem(itemKey)}
                          className="flex w-full items-center justify-between gap-4 p-6 text-left cursor-pointer"
                        >
                          <span className="font-display text-base font-bold text-[#0b1f4d]">
                            {item.question}
                          </span>
                          <ChevronDown
                            className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${
                              isOpen ? "rotate-180 text-brand" : ""
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div className="border-t border-slate-100 px-6 pb-6 pt-4 text-sm leading-relaxed text-slate-600">
                            {item.answer}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. STILL NEED HELP */}
      <section id="disputes" className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8 scroll-mt-20">
        <CmsBoxGroup
          groupId="helpCards"
          templates={HELP_CARDS}
          gridClassName="grid gap-6 md:grid-cols-3"
          renderItem={(tpl) => {
            const Icon =
              tpl.icon === "route" ? Route : tpl.icon === "grid" ? LayoutGrid : Headset;
            return (
              <Link
                href={tpl.href}
                className="group rounded-2xl border border-slate-200/90 bg-white p-7 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-brand hover:shadow-lg block"
              >
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-brand transition duration-200 group-hover:scale-105 group-hover:bg-brand group-hover:text-white">
                  <Icon className="h-6 w-6" />
                </div>
                <h2 className="mt-4 font-display text-lg font-bold text-[#0b1f4d] transition-colors group-hover:text-brand">
                  <CmsText id="title" defaultText={tpl.defaults.title} />
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">
                  <CmsText id="desc" defaultText={tpl.defaults.desc} />
                </p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-brand">
                  <CmsText id="link" defaultText={tpl.defaults.link} />{" "}
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </span>
              </Link>
            );
          }}
        />
      </section>
      </div>
    </CmsPageProvider>
  );
}
