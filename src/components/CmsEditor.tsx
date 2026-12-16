"use client";

import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckCircle2,
  ExternalLink,
  Eye,
  Globe,
  History,
  Italic,
  Laptop,
  Layers,
  Link as LinkIcon,
  List,
  ListOrdered,
  Plus,
  RemoveFormatting,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Strikethrough,
  Tablet,
  Trash2,
  Underline,
  Wallet,
  Clock,
  Award,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PromptDialog } from "@/components/ui/prompt-dialog";
import Landing from "@/routes/index";
import GuestHome from "@/routes/guest-home";
import About from "@/routes/about";
import HowItWorks from "@/routes/how-it-works";
import { ServicesCatalog } from "@/components/ServicesCatalog";
import ForClients from "@/routes/for-clients";
import ForPros from "@/routes/for-professionals";
import Pricing from "@/routes/pricing";
import FAQ, { type FAQCategory } from "@/routes/faq";
import Contact from "@/routes/contact";
import ProfessionalHome from "@/routes/professional-home";
import MarketingVisualPage from "@/components/MarketingVisualPage";
import type { HomeContent, HomeFeature } from "@/lib/home-cms-shared";
import type { CompleteCategoryHierarchy } from "@/lib/queries/categories-hierarchy";
import type { PageTextsMap } from "@/components/cms/CmsText";
import type {
  MarketingPageContent,
  MarketingItem,
  MarketingPageId,
} from "@/lib/marketing-cms-shared";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type PageOption = {
  slug: string;
  title: string;
  href: string;
  isCustom: boolean;
};

const DEFAULT_PAGES: PageOption[] = [
  { slug: "home", title: "Home", href: "/", isCustom: false },
  { slug: "guest-home", title: "Pre-Login Home", href: "/", isCustom: false },
  { slug: "about", title: "About Us", href: "/about", isCustom: false },
  { slug: "how-it-works", title: "How It Works", href: "/how-it-works", isCustom: false },
  { slug: "services", title: "Services", href: "/services", isCustom: false },
  { slug: "for-clients", title: "For Clients", href: "/for-clients", isCustom: false },
  { slug: "for-professionals", title: "For Professionals", href: "/for-professionals", isCustom: false },
  { slug: "pricing", title: "Pricing", href: "/pricing", isCustom: false },
  { slug: "faq", title: "FAQ", href: "/faq", isCustom: false },
  { slug: "contact", title: "Contact", href: "/contact", isCustom: false },
  { slug: "professional-home", title: "Professional Home", href: "/professional-home", isCustom: false },
];

type PageDraftSnapshot = {
  homeContent: HomeContent;
  marketingContent: MarketingPageContent;
  pageTexts: PageTextsMap;
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
};

const fallbackHomeContent: HomeContent = {
  hero: {
    eyebrow: "VERIFIED MARKETPLACE PROFESSIONALS",
    title: "Find trusted professionals for work that matters.",
    description: "Post work, compare qualified professionals, and manage every project in one place.",
    primaryCta: "Browse professionals",
    secondaryCta: "Dashboard",
  },
  features: [
    {
      id: "projects",
      title: "Project Management",
      description: "Track progress, communicate in real-time, and manage all projects in one centralized dashboard.",
      icon: "briefcase",
    },
    {
      id: "verified",
      title: "Verified Professionals",
      description: "All professionals are verified and vetted to ensure quality work and your peace of mind.",
      icon: "shield",
    },
    {
      id: "matching",
      title: "Expert Matching",
      description: "Get matched with professionals that best fit your project needs and budget requirements.",
      icon: "users",
    },
    {
      id: "escrow",
      title: "100% Milestone Escrow",
      description: "Funds are protected safely in escrow and released only when you approve the deliverables.",
      icon: "wallet",
    },
  ],
};

const fallbackMarketingContent: MarketingPageContent = {
  hero: {
    label: "VERIFIED SERVICES",
    title: "A simpler, safer way to get work done",
    description: "Connect with vetted professionals backed by secure milestone escrow protection.",
  },
  items: [
    {
      id: "item-1",
      title: "Verified Trust & Identity",
      description: "Every professional undergoes background screening and government credential verification.",
      icon: "shield",
    },
    {
      id: "item-2",
      title: "Guaranteed Milestone Escrow",
      description: "Payments are deposited safely in escrow before work begins and released upon your approval.",
      icon: "wallet",
    },
    {
      id: "item-3",
      title: "Fast Response & Turnaround",
      description: "Receive competitive proposals from top-rated professionals in your area within minutes.",
      icon: "clock",
    },
  ],
};

export default function CmsEditor({
  serviceHierarchy,
  faqCategories,
}: {
  serviceHierarchy?: CompleteCategoryHierarchy;
  faqCategories?: FAQCategory[];
} = {}) {
  const [pagesList, setPagesList] = useState<PageOption[]>(DEFAULT_PAGES);
  const [selectedSlug, setSelectedSlug] = useState<string>("home");
  const [status, setStatus] = useState<"loading" | "ready" | "saving" | "saved" | "error">("loading");
  const [dirty, setDirty] = useState<boolean>(false);
  const [savingAll, setSavingAll] = useState<boolean>(false);
  const [draftsBySlug, setDraftsBySlug] = useState<Record<string, PageDraftSnapshot>>({});
  const draftsRef = useRef<Record<string, PageDraftSnapshot>>({});
  draftsRef.current = draftsBySlug;
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);

  // Content state for home vs marketing/custom & full-page texts
  const [homeContent, setHomeContent] = useState<HomeContent>(fallbackHomeContent);
  const [marketingContent, setMarketingContent] = useState<MarketingPageContent>(fallbackMarketingContent);
  const [pageTexts, setPageTexts] = useState<PageTextsMap>({});

  // Modals
  const [addBoxOpen, setAddBoxOpen] = useState(false);
  const [newPageOpen, setNewPageOpen] = useState(false);
  const [seoOpen, setSeoOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant: "default" | "destructive";
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [restoringVersion, setRestoringVersion] = useState<number | null>(null);
  const [versions, setVersions] = useState<
    Array<{ id: number; versionNo: number; createdBy: number | null; createdAt: string; title: string | null }>
  >([]);
  const [reloadNonce, setReloadNonce] = useState(0);

  // New Page form
  const [newPageTitle, setNewPageTitle] = useState("");
  const [newPageSlug, setNewPageSlug] = useState("");
  const [creatingPage, setCreatingPage] = useState(false);

  // SEO state
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [metaKeywords, setMetaKeywords] = useState("");

  // Load pages list on mount
  useEffect(() => {
    void fetch("/api/admin/cms?action=list", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { pages?: PageOption[] };
        if (Array.isArray(data.pages) && data.pages.length > 0) {
          setPagesList(data.pages);
        }
      })
      .catch(() => {});
  }, []);

  // Fetch page content when selectedSlug changes (or restore unsaved local draft if present)
  useEffect(() => {
    setSelectedBoxId(null);

    const savedDraft = draftsRef.current[selectedSlug];
    if (savedDraft) {
      setHomeContent(savedDraft.homeContent);
      setMarketingContent(savedDraft.marketingContent);
      setPageTexts(savedDraft.pageTexts);
      setMetaTitle(savedDraft.metaTitle);
      setMetaDescription(savedDraft.metaDescription);
      setMetaKeywords(savedDraft.metaKeywords);
      setDirty(true);
      setStatus("ready");
      return;
    }

    setStatus("loading");
    setDirty(false);

    const activePage = pagesList.find((p) => p.slug === selectedSlug);
    const title = activePage?.title || selectedSlug;
    setMetaTitle(`${title} | Klick-Pro`);

    void fetch(`/api/admin/cms?page=${encodeURIComponent(selectedSlug)}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Load failed");
        const data = await res.json();

        if (selectedSlug === "home" || selectedSlug === "professional-home") {
          if (data.homeContent) {
            setHomeContent(data.homeContent);
          } else {
            const hero = data.hero || fallbackHomeContent.hero;
            const features = Array.isArray(data.boxes) && data.boxes.length > 0
              ? data.boxes
              : Array.isArray(data.features) && data.features.length > 0
                ? data.features
                : fallbackHomeContent.features;
            setHomeContent({ hero, features });
          }
          setPageTexts(data.pageTexts && typeof data.pageTexts === "object" ? data.pageTexts : {});
          setMetaDescription(data.hero?.description || "");
        } else {
          const hero = {
            label: data.hero?.eyebrow || data.hero?.label || "VERIFIED PLATFORM",
            title: data.hero?.title || `${title}`,
            description: data.hero?.description || "Explore verified services with escrow safeguards.",
          };
          const items: MarketingItem[] = Array.isArray(data.boxes) && data.boxes.length > 0
            ? data.boxes.map((b: { id: string; title: string; description: string; icon?: string; buttonText?: string; buttonLink?: string }) => ({
                id: b.id,
                title: b.title,
                description: b.description,
                icon: b.icon || "shield",
                buttonText: b.buttonText || "Learn more",
                buttonLink: b.buttonLink || "/services",
              }))
            : Array.isArray(data.items) && data.items.length > 0
              ? data.items.map((i: MarketingItem) => ({
                  ...i,
                  buttonText: i.buttonText || "Learn more",
                  buttonLink: i.buttonLink || "/services",
                }))
              : fallbackMarketingContent.items;
          const cta = data.cta || {
            title: "Get started today",
            primaryBtn: "Post a Job",
            primaryLink: "/post-job",
            secondaryBtn: "Become a Professional",
            secondaryLink: "/signup",
          };
          setMarketingContent({ hero, items, cta });
          setPageTexts(data.pageTexts && typeof data.pageTexts === "object" ? data.pageTexts : {});
          setMetaDescription(hero.description || "");
        }

        if (data.seo?.metaTitle) setMetaTitle(data.seo.metaTitle);
        if (data.seo?.metaDescription) setMetaDescription(data.seo.metaDescription);
        if (data.seo?.keywords) setMetaKeywords(data.seo.keywords);

        setStatus("saved");
      })
      .catch(() => {
        setStatus("ready");
      });
  }, [selectedSlug, pagesList, reloadNonce]);

  const buildPayloadForSlug = (slug: string, snapshot: PageDraftSnapshot): Record<string, unknown> => {
    if (slug === "home" || slug === "professional-home") {
      return {
        slug,
        title: slug === "home" ? "Home" : "Professional Home",
        hero: snapshot.homeContent.hero,
        boxes: snapshot.homeContent.features,
        homeContent: snapshot.homeContent,
        pageTexts: snapshot.pageTexts,
        seo: {
          metaTitle: snapshot.metaTitle,
          metaDescription: snapshot.metaDescription,
          keywords: snapshot.metaKeywords,
        },
      };
    }
    const activePage = pagesList.find((p) => p.slug === slug);
    const syncedHero = {
      eyebrow: snapshot.pageTexts["hero.label"] ?? snapshot.marketingContent.hero.label,
      title: snapshot.pageTexts["hero.title"] ?? snapshot.marketingContent.hero.title,
      description: snapshot.pageTexts["hero.description"] ?? snapshot.marketingContent.hero.description,
    };
    return {
      slug,
      title: activePage?.title || slug,
      hero: syncedHero,
      boxes: snapshot.marketingContent.items,
      pageTexts: snapshot.pageTexts,
      cta: snapshot.marketingContent.cta,
      seo: {
        metaTitle: snapshot.metaTitle,
        metaDescription: snapshot.metaDescription,
        keywords: snapshot.metaKeywords,
      },
    };
  };

  const currentSnapshot = (): PageDraftSnapshot => ({
    homeContent,
    marketingContent,
    pageTexts,
    metaTitle,
    metaDescription,
    metaKeywords,
  });

  // Save current page content to API
  const handleSave = async () => {
    setStatus("saving");
    try {
      const payload = buildPayloadForSlug(selectedSlug, currentSnapshot());
      const res = await fetch("/api/admin/cms", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error("Save request failed");
      setDraftsBySlug((prev) => {
        if (!(selectedSlug in prev)) return prev;
        const next = { ...prev };
        delete next[selectedSlug];
        return next;
      });
      setStatus("saved");
      setDirty(false);
      toast.success("Page published live to the website!");
    } catch {
      setStatus("error");
      toast.error("Unable to save changes. Please try again.");
    }
  };

  // Save all edited drafts + republish/revalidate all CMS pages
  const handleSaveAllPages = async () => {
    setSavingAll(true);
    setStatus("saving");
    try {
      const combinedDrafts: Record<string, PageDraftSnapshot> = { ...draftsBySlug };
      if (dirty) {
        combinedDrafts[selectedSlug] = currentSnapshot();
      } else if (!(selectedSlug in combinedDrafts)) {
        // Ensure current page snapshot is also included cleanly when saving all
        combinedDrafts[selectedSlug] = currentSnapshot();
      }

      const payloads = Object.entries(combinedDrafts).map(([slug, snap]) =>
        buildPayloadForSlug(slug, snap),
      );

      const res = await fetch("/api/admin/cms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-all",
          pages: payloads,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        savedCount?: number;
        revalidatedCount?: number;
        error?: string;
      } | null;

      if (!res.ok) throw new Error(data?.error || "Save all pages request failed");

      setDraftsBySlug({});
      setDirty(false);
      setStatus("saved");
      const editedCount = Object.keys(draftsBySlug).length + (dirty && !(selectedSlug in draftsBySlug) ? 1 : 0);
      toast.success(
        editedCount > 1
          ? `Saved ${editedCount} edited pages and published all website pages live!`
          : `All ${data?.revalidatedCount ?? pagesList.length} pages saved and published live!`,
      );
    } catch {
      setStatus("error");
      toast.error("Unable to save all pages right now. Please try again.");
    } finally {
      setSavingAll(false);
    }
  };

  // Add Box to current page (without adding extra button or link defaults)
  const handleAddBox = (preset?: Partial<MarketingItem>) => {
    const newId = `box-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newTitle = preset?.title || "New Service Guarantee";
    const newDesc = preset?.description || "Click directly here to change this text.";
    const newIcon = preset?.icon || "shield";

    if (selectedSlug === "home" || selectedSlug === "professional-home") {
      const newFeature: HomeFeature = {
        id: newId,
        title: newTitle,
        description: newDesc,
        icon: newIcon,
      };
      setHomeContent({
        ...homeContent,
        features: [...homeContent.features, newFeature],
      });
    } else {
      const newItem: MarketingItem = {
        id: newId,
        title: newTitle,
        description: newDesc,
        icon: newIcon,
      };
      setMarketingContent({
        ...marketingContent,
        items: [...marketingContent.items, newItem],
      });
    }

    setSelectedBoxId(newId);
    setDirty(true);
    setAddBoxOpen(false);
    toast.success("Content box added!");
  };

  // Create new dynamic page
  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPageTitle.trim() || !newPageSlug.trim()) {
      toast.error("Please enter a title and slug.");
      return;
    }
    setCreatingPage(true);
    try {
      const res = await fetch("/api/admin/cms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newPageTitle.trim(), slug: newPageSlug.trim() }),
      });
      const data = (await res.json()) as { success?: boolean; page?: { slug: string; title: string }; error?: string };
      if (!res.ok || !data.page) throw new Error(data.error || "Failed to create page");

      const created = data.page;
      const newOption: PageOption = {
        slug: created.slug,
        title: created.title,
        href: `/p/${created.slug}`,
        isCustom: true,
      };

      setPagesList((prev) => [...prev, newOption]);
      setSelectedSlug(created.slug);
      setNewPageOpen(false);
      setNewPageTitle("");
      setNewPageSlug("");
      toast.success(`Created dynamic page "${created.title}" successfully!`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to create page");
    } finally {
      setCreatingPage(false);
    }
  };

  // Delete custom dynamic page
  const handleDeletePage = () => {
    const activePage = pagesList.find((p) => p.slug === selectedSlug);
    if (!activePage?.isCustom) return;
    setConfirmAction({
      title: `Delete "${activePage.title}"?`,
      description: `Are you sure you want to permanently delete "${activePage.title}"? This action cannot be undone.`,
      confirmLabel: "Delete Page",
      variant: "destructive",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/admin/cms?slug=${encodeURIComponent(selectedSlug)}`, {
            method: "DELETE",
          });
          if (!res.ok) throw new Error("Delete failed");
          toast.success(`Deleted page "${activePage.title}"`);
          setPagesList((prev) => prev.filter((p) => p.slug !== selectedSlug));
          setSelectedSlug("home");
        } catch {
          toast.error("Failed to delete page.");
        }
      },
    });
  };

  const activePage = pagesList.find((p) => p.slug === selectedSlug);
  const liveWebsiteUrl = activePage?.href || (activePage?.isCustom ? `/p/${selectedSlug}` : `/${selectedSlug}`);
  const supportsDynamicBoxes =
    selectedSlug === "home" || selectedSlug === "professional-home" || Boolean(activePage?.isCustom);

  const handlePageTextChange = (key: string, value: string) => {
    setPageTexts((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const handleOpenHistory = async () => {
    setHistoryOpen(true);
    setVersionsLoading(true);
    try {
      const res = await fetch(`/api/admin/cms?action=versions&page=${encodeURIComponent(selectedSlug)}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load history");
      const data = (await res.json()) as {
        versions?: Array<{
          id: number;
          versionNo: number;
          createdBy: number | null;
          createdAt: string;
          title: string | null;
        }>;
      };
      setVersions(Array.isArray(data.versions) ? data.versions : []);
    } catch {
      toast.error("Unable to load page revision history.");
    } finally {
      setVersionsLoading(false);
    }
  };

  const handleRestoreVersion = (versionNo: number) => {
    setConfirmAction({
      title: `Restore Version #${versionNo}?`,
      description: `Restore "${activePage?.title || selectedSlug}" to Version #${versionNo}? This will publish that version live.`,
      confirmLabel: `Restore Version #${versionNo}`,
      variant: "default",
      onConfirm: async () => {
        setRestoringVersion(versionNo);
        try {
          const res = await fetch("/api/admin/cms", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "restore", slug: selectedSlug, versionNo }),
          });
          if (!res.ok) throw new Error("Restore failed");
          const nextDrafts = { ...draftsRef.current };
          delete nextDrafts[selectedSlug];
          draftsRef.current = nextDrafts;
          setDraftsBySlug(nextDrafts);
          toast.success(`Restored to Version #${versionNo} and published live.`);
          setHistoryOpen(false);
          setDirty(false);
          setReloadNonce((n) => n + 1);
        } catch {
          toast.error("Unable to restore version. Please try again.");
        } finally {
          setRestoringVersion(null);
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* ================= TOP CMS HEADER CONTROLS ================= */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700 border border-blue-200">
              <Layers className="h-3.5 w-3.5" />
              Live Webpage Editor
            </span>
            <span className="text-xs font-medium text-slate-400">· Click text to edit &middot; Move boxes</span>
          </div>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Webpage Editor
          </h1>
          <p className="mt-1 text-sm font-medium text-slate-500">
            Edit text directly, add/remove/move boxes, and publish changes straight to the website.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Page Picker (ZERO .html) */}
          <div className="flex w-full sm:w-auto items-center gap-2 min-w-0">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 shrink-0">
              Page:
            </label>
            <select
              value={selectedSlug}
              onChange={(e) => {
                const nextSlug = e.target.value;
                if (nextSlug === selectedSlug) return;
                const nextDrafts = { ...draftsRef.current };
                if (dirty) {
                  nextDrafts[selectedSlug] = currentSnapshot();
                } else {
                  delete nextDrafts[selectedSlug];
                }
                draftsRef.current = nextDrafts;
                setDraftsBySlug(nextDrafts);
                setSelectedSlug(nextSlug);
              }}
              className="h-10 w-full sm:w-auto max-w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 shadow-2xs outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 transition"
            >
              {pagesList.map((p) => {
                const isEdited =
                  (p.slug === selectedSlug && dirty) ||
                  (p.slug !== selectedSlug && p.slug in draftsBySlug);
                return (
                  <option key={p.slug} value={p.slug} className="text-slate-900">
                    {p.title}
                    {p.isCustom ? " (Custom)" : ""}
                    {isEdited ? " • Edited" : ""}
                  </option>
                );
              })}
            </select>
          </div>

          {/* New Dynamic Page Trigger */}
          <button
            type="button"
            onClick={() => setNewPageOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
            title="Create a new dynamic CMS page"
          >
            <Plus className="h-4 w-4 text-blue-600" />
            <span>New Page</span>
          </button>

          {/* Add Box Modal Trigger (only on pages with dynamic box grids) */}
          {supportsDynamicBoxes && (
            <button
              type="button"
              onClick={() => setAddBoxOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 transition shadow-2xs"
            >
              <Plus className="h-4 w-4" />
              <span>Add Box</span>
            </button>
          )}

          {/* SEO Modal Trigger */}
          <button
            type="button"
            onClick={() => setSeoOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
          >
            <Globe className="h-4 w-4 text-blue-600" />
            <span>SEO &amp; Meta</span>
          </button>

          {/* Revision History Modal Trigger */}
          <button
            type="button"
            onClick={() => void handleOpenHistory()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
            title="View and restore past database revisions"
          >
            <History className="h-4 w-4 text-slate-600" />
            <span>History</span>
          </button>

          {/* View Live on Website */}
          <a
            href={liveWebsiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
            title="View this page live on the website in a new tab"
          >
            <Eye className="h-4 w-4 text-emerald-600" />
            <span>Live Website</span>
            <ExternalLink className="h-3 w-3 text-slate-400" />
          </a>

          {/* Delete Page button if custom */}
          {activePage?.isCustom && (
            <button
              type="button"
              onClick={() => void handleDeletePage()}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition shadow-2xs"
              title="Delete this custom CMS page"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}

          {/* Save & Publish Button */}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={status === "saving" || savingAll}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-blue-500/20 hover:bg-blue-500 disabled:opacity-60 transition cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{status === "saving" && !savingAll ? "Publishing…" : "Save & Publish"}</span>
          </button>

          {/* Save All Pages Button */}
          {(() => {
            const dirtyCount =
              Object.keys(draftsBySlug).filter((s) => s !== selectedSlug).length + (dirty ? 1 : 0);
            return (
              <button
                type="button"
                onClick={() => void handleSaveAllPages()}
                disabled={status === "saving" || savingAll}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-emerald-600/20 hover:bg-emerald-500 disabled:opacity-60 transition cursor-pointer"
                title="Save all edited pages and publish every CMS page live"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {savingAll
                    ? "Saving All Pages…"
                    : dirtyCount > 1
                      ? `Save All Pages (${dirtyCount})`
                      : "Save All Pages"}
                </span>
              </button>
            );
          })()}
        </div>
      </div>

      {/* Unsaved Changes Notification */}
      {(dirty || Object.keys(draftsBySlug).length > 0) && (() => {
        const queuedCount =
          Object.keys(draftsBySlug).filter((s) => s !== selectedSlug).length + (dirty ? 1 : 0);
        return (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900 shadow-2xs">
            <span>
              {queuedCount > 1
                ? `You have unsaved changes across ${queuedCount} pages. Click "Save All Pages" to publish them all live.`
                : 'You have unsaved changes. Don\'t forget to click "Save & Publish" or "Save All Pages" to apply to the website.'}
            </span>
            <div className="flex items-center gap-2">
              {dirty && (
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  className="rounded-lg bg-amber-600 px-3 py-1 text-white hover:bg-amber-500 transition cursor-pointer"
                >
                  Save This Page
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSaveAllPages()}
                className="rounded-lg bg-emerald-600 px-3 py-1 text-white hover:bg-emerald-500 transition cursor-pointer"
              >
                Save All Pages{queuedCount > 1 ? ` (${queuedCount})` : ""}
              </button>
            </div>
          </div>
        );
      })()}

      {/* ================= PERSISTENT TOOLBAR (FORMATTING & DEVICE VIEWPORT) ================= */}
      <div className="sticky top-20 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/95 p-2.5 shadow-md shadow-slate-900/5 backdrop-blur-md">
        <RichFormattingToolbar />

        {/* Viewport Switcher */}
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            title="Desktop View (100%)"
            onClick={() => setViewport("desktop")}
            className={`rounded-lg p-1.5 transition ${
              viewport === "desktop" ? "bg-white text-blue-700 shadow-xs" : "text-slate-500 hover:text-slate-900"
            }`}
          >
            <Laptop className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Tablet View (768px)"
            onClick={() => setViewport("tablet")}
            className={`rounded-lg p-1.5 transition ${
              viewport === "tablet" ? "bg-white text-blue-700 shadow-xs" : "text-slate-500 hover:text-slate-900"
            }`}
          >
            <Tablet className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Mobile View (375px)"
            onClick={() => setViewport("mobile")}
            className={`rounded-lg p-1.5 transition ${
              viewport === "mobile" ? "bg-white text-blue-700 shadow-xs" : "text-slate-500 hover:text-slate-900"
            }`}
          >
            <Smartphone className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* ================= LIVE CANVAS PREVIEW (SAME TO SAME LIKE WEBSITE PAGE, NO HEADER & NO FOOTER) ================= */}
      {status === "loading" && (
        <div className="py-20 text-center font-medium text-slate-500">
          <Sparkles className="mx-auto mb-3 h-8 w-8 animate-pulse text-blue-500" />
          Loading visual editor…
        </div>
      )}

      {status !== "loading" && (
        <div className="flex justify-center transition-all duration-300">
          <div
            onClickCapture={(e) => {
              const target = e.target as HTMLElement;
              // Always allow CMS toolbar buttons, icon selectors, and interactive CMS controls
              if (target.closest("[data-cms-toolbar='true']")) {
                return;
              }
              // Allow text editing inside contentEditable while preventing link navigation / submit
              if (target.isContentEditable || target.closest("[contenteditable='true']")) {
                const linkOrSubmit = target.closest("a, button[type='submit'], input[type='submit']");
                if (linkOrSubmit) {
                  e.preventDefault();
                }
                return;
              }
              // Prevent link navigation or form submissions while letting clicks bubble for box selection
              const interactive = target.closest("a, button, input[type='submit'], input[type='button']");
              if (interactive) {
                e.preventDefault();
              }
            }}
            onSubmitCapture={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className={`w-full overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl transition-all duration-300 ${
              viewport === "tablet"
                ? "max-w-[768px] ring-8 ring-slate-200/80 my-4"
                : viewport === "mobile"
                  ? "max-w-[390px] ring-12 ring-slate-300 my-6 shadow-2xl"
                  : "max-w-full"
            }`}
          >
            {/* Visual Canvas Notice Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-100/90 px-4 py-2 text-[11px] font-bold text-slate-600">
              <span>CANVAS &middot; {activePage?.title || selectedSlug} (Live Website View &middot; Header/Footer Hidden)</span>
              <span className="text-blue-600 font-semibold">Editable Webpage Mode</span>
            </div>

            {/* RENDER ACTUAL WEBSITE PAGE (SAME TO SAME, NO HEADER & NO FOOTER) */}
            {selectedSlug === "home" ? (
              <Landing
                isAuthenticated={false}
                homeContent={homeContent}
                cmsMode={true}
                onHomeChange={(newContent) => {
                  setHomeContent(newContent);
                  setDirty(true);
                }}
                selectedFeatureId={selectedBoxId}
                onFeatureSelect={setSelectedBoxId}
                onFeatureDelete={(id) => {
                  if (homeContent.features.length <= 1) return;
                  setHomeContent({
                    ...homeContent,
                    features: homeContent.features.filter((f) => f.id !== id),
                  });
                  setDirty(true);
                  toast.success("Box removed");
                }}
                onFeatureDuplicate={(id) => {
                  const idx = homeContent.features.findIndex((f) => f.id === id);
                  if (idx < 0) return;
                  const source = homeContent.features[idx];
                  if (!source) return;
                  const newId = `feature-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                  const copy = { ...source, id: newId, title: `${source.title} (Copy)` };
                  const next = [...homeContent.features];
                  next.splice(idx + 1, 0, copy);
                  setHomeContent({ ...homeContent, features: next });
                  setDirty(true);
                  toast.success("Box duplicated");
                }}
              />
            ) : selectedSlug === "guest-home" ? (
              <GuestHome
                cmsMode={true}
                pageTexts={pageTexts}
                onTextChange={handlePageTextChange}
              />
            ) : selectedSlug === "about" ? (
              <About
                cmsMode={true}
                cmsContent={{
                  hero: marketingContent.hero,
                  cards: [],
                  sectionOrder: ["hero", "features"],
                  updatedAt: null,
                }}
                pageTexts={pageTexts}
                onTextChange={handlePageTextChange}
              />
            ) : selectedSlug === "how-it-works" ? (
              <HowItWorks
                cmsMode={true}
                cmsContent={marketingContent}
                pageTexts={pageTexts}
                onTextChange={handlePageTextChange}
              />
            ) : selectedSlug === "services" ? (
              <ServicesCatalog
                data={serviceHierarchy}
                cmsMode={true}
                pageTexts={pageTexts}
                onTextChange={handlePageTextChange}
              />
            ) : selectedSlug === "for-clients" ? (
              <ForClients
                cmsMode={true}
                pageTexts={pageTexts}
                onTextChange={handlePageTextChange}
              />
            ) : selectedSlug === "for-professionals" ? (
              <ForPros
                cmsMode={true}
                pageTexts={pageTexts}
                onTextChange={handlePageTextChange}
              />
            ) : selectedSlug === "pricing" ? (
              <Pricing
                cmsMode={true}
                pageTexts={pageTexts}
                onTextChange={handlePageTextChange}
              />
            ) : selectedSlug === "faq" ? (
              <FAQ
                initialData={faqCategories}
                cmsMode={true}
                pageTexts={pageTexts}
                onTextChange={handlePageTextChange}
              />
            ) : selectedSlug === "contact" ? (
              <Contact
                cmsMode={true}
                pageTexts={pageTexts}
                onTextChange={handlePageTextChange}
              />
            ) : selectedSlug === "professional-home" ? (
              <ProfessionalHome
                homeContent={homeContent}
                cmsMode={true}
                onHomeChange={(newContent) => {
                  setHomeContent(newContent);
                  setDirty(true);
                }}
                pageTexts={pageTexts}
                onTextChange={handlePageTextChange}
                selectedFeatureId={selectedBoxId}
                onFeatureSelect={setSelectedBoxId}
                onFeatureDelete={(id) => {
                  if (homeContent.features.length <= 1) return;
                  setHomeContent({
                    ...homeContent,
                    features: homeContent.features.filter((f) => f.id !== id),
                  });
                  setDirty(true);
                  toast.success("Box removed");
                }}
                onFeatureDuplicate={(id) => {
                  const idx = homeContent.features.findIndex((f) => f.id === id);
                  if (idx < 0) return;
                  const source = homeContent.features[idx];
                  if (!source) return;
                  const newId = `feature-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                  const copy = { ...source, id: newId, title: `${source.title} (Copy)` };
                  const next = [...homeContent.features];
                  next.splice(idx + 1, 0, copy);
                  setHomeContent({ ...homeContent, features: next });
                  setDirty(true);
                  toast.success("Box duplicated");
                }}
              />
            ) : (
              <MarketingVisualPage
                page={selectedSlug as MarketingPageId}
                content={marketingContent}
                cmsMode={true}
                selectedId={selectedBoxId}
                onSelect={setSelectedBoxId}
                onChange={(newContent) => {
                  setMarketingContent(newContent);
                  setDirty(true);
                }}
                onDelete={(id) => {
                  if (marketingContent.items.length <= 1) return;
                  setMarketingContent({
                    ...marketingContent,
                    items: marketingContent.items.filter((item) => item.id !== id),
                  });
                  setDirty(true);
                  toast.success("Box removed");
                }}
                onDuplicate={(id) => {
                  const idx = marketingContent.items.findIndex((item) => item.id === id);
                  if (idx < 0) return;
                  const source = marketingContent.items[idx];
                  if (!source) return;
                  const newId = `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                  const copy = { ...source, id: newId, title: `${source.title} (Copy)` };
                  const next = [...marketingContent.items];
                  next.splice(idx + 1, 0, copy);
                  setMarketingContent({ ...marketingContent, items: next });
                  setDirty(true);
                  toast.success("Box duplicated");
                }}
              />
            )}
          </div>
        </div>
      )}

      {/* ================= MODAL: ADD BOX ================= */}
      <Dialog open={addBoxOpen} onOpenChange={setAddBoxOpen}>
        <DialogContent className="max-w-2xl rounded-3xl bg-white p-6 sm:p-8 border-slate-200">
          <DialogHeader>
            <DialogTitle className="font-display font-extrabold text-xl text-slate-900">
              Add Content Box to {activePage?.title || selectedSlug}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Select a pre-designed layout preset to insert into this page.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() =>
                handleAddBox({
                  title: "Trust & Identity Verification",
                  description: "Every professional is verified with government ID and background checks.",
                  icon: "shield",
                })
              }
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-left hover:border-blue-400 hover:bg-blue-50/40 transition"
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="font-bold text-sm text-slate-900">Trust &amp; Verification</p>
                <p className="mt-1 text-xs text-slate-500">Highlight security, badges, and background screening.</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                handleAddBox({
                  title: "Milestone Escrow Protection",
                  description: "Funds are safely deposited in escrow and released only upon approval.",
                  icon: "wallet",
                })
              }
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-left hover:border-blue-400 hover:bg-blue-50/40 transition"
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <p className="font-bold text-sm text-slate-900">Payment &amp; Escrow</p>
                <p className="mt-1 text-xs text-slate-500">Highlight milestone deposits and release workflows.</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                handleAddBox({
                  title: "Fast Verified Proposals",
                  description: "Receive competitive proposals from top-rated professionals in minutes.",
                  icon: "clock",
                })
              }
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-left hover:border-blue-400 hover:bg-blue-50/40 transition"
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <p className="font-bold text-sm text-slate-900">Speed &amp; Efficiency</p>
                <p className="mt-1 text-xs text-slate-500">Highlight immediate proposals and project turnaround.</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                handleAddBox({
                  title: "Quality Deliverables Guarantee",
                  description: "Clear expectations and mediation ensure every project meets your standards.",
                  icon: "award",
                })
              }
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-left hover:border-blue-400 hover:bg-blue-50/40 transition"
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-purple-100 text-purple-700">
                <Award className="h-5 w-5" />
              </div>
              <div>
                <p className="font-bold text-sm text-slate-900">Quality Guarantee</p>
                <p className="mt-1 text-xs text-slate-500">Highlight high rating benchmarks and workmanship.</p>
              </div>
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ================= MODAL: CREATE NEW PAGE ================= */}
      <Dialog open={newPageOpen} onOpenChange={setNewPageOpen}>
        <DialogContent className="max-w-md rounded-3xl bg-white p-6 sm:p-8 border-slate-200">
          <DialogHeader>
            <DialogTitle className="font-display font-extrabold text-xl text-slate-900">
              Create New Website Page
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Add a new dynamic CMS page to the website without code or static files.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleCreatePage(e)} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Page Title
              </label>
              <input
                type="text"
                value={newPageTitle}
                onChange={(e) => {
                  setNewPageTitle(e.target.value);
                  if (!newPageSlug) {
                    setNewPageSlug(
                      e.target.value
                        .toLowerCase()
                        .trim()
                        .replace(/[^a-z0-9]+/g, "-"),
                    );
                  }
                }}
                placeholder="e.g. Security &amp; Guarantees"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 transition"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                URL Slug (No .html)
              </label>
              <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="font-semibold text-slate-400">/p/</span>
                <input
                  type="text"
                  value={newPageSlug}
                  onChange={(e) =>
                    setNewPageSlug(
                      e.target.value
                        .toLowerCase()
                        .trim()
                        .replace(/[^a-z0-9-]+/g, "-"),
                    )
                  }
                  placeholder="security-guarantees"
                  className="w-full bg-transparent font-bold text-slate-900 outline-none"
                  required
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                This page will connect to the live website at /p/{newPageSlug || "your-slug"}.
              </p>
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setNewPageOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingPage}
                className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-md shadow-blue-500/20 hover:bg-blue-500 disabled:opacity-60 transition"
              >
                {creatingPage ? "Creating Page…" : "Create & Edit"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ================= MODAL: SEO & META ================= */}
      <Dialog open={seoOpen} onOpenChange={setSeoOpen}>
        <DialogContent className="max-w-xl rounded-3xl bg-white p-6 sm:p-8 border-slate-200">
          <DialogHeader>
            <DialogTitle className="font-display font-extrabold text-xl text-slate-900">
              SEO &amp; Search Engine Metadata
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Configure search engine snippets and keywords for {activePage?.title || selectedSlug}.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Meta Title (Browser Tab &amp; Google)
              </label>
              <input
                type="text"
                value={metaTitle}
                onChange={(e) => {
                  setMetaTitle(e.target.value);
                  setDirty(true);
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Meta Description
              </label>
              <textarea
                rows={3}
                value={metaDescription}
                onChange={(e) => {
                  setMetaDescription(e.target.value);
                  setDirty(true);
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Keywords (comma separated)
              </label>
              <input
                type="text"
                value={metaKeywords}
                onChange={(e) => {
                  setMetaKeywords(e.target.value);
                  setDirty(true);
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            {/* Google Search Result Preview */}
            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Search Engine Result Preview
              </span>
              <p className="mt-1 text-sm font-semibold text-blue-800 line-clamp-1">
                {metaTitle || `${activePage?.title || selectedSlug} | Klick-Pro`}
              </p>
              <p className="text-[11px] text-emerald-700">
                https://klick-pro.com/p/{selectedSlug}
              </p>
              <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                {metaDescription || "Connect with vetted service professionals with milestone escrow."}
              </p>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setSeoOpen(false)}
                className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white hover:bg-blue-500 transition"
              >
                Done
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ================= MODAL: REVISION HISTORY ================= */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-lg rounded-3xl bg-white p-6 sm:p-8 border-slate-200">
          <DialogHeader>
            <DialogTitle className="font-display font-extrabold text-xl text-slate-900">
              Revision History
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Database snapshots saved for {activePage?.title || selectedSlug}. Restore any prior version instantly.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 max-h-80 space-y-2.5 overflow-y-auto pr-1">
            {versionsLoading ? (
              <p className="py-6 text-center text-xs font-medium text-slate-500">
                Loading saved revisions…
              </p>
            ) : versions.length === 0 ? (
              <p className="py-6 text-center text-xs font-medium text-slate-500">
                No saved versions recorded for this page yet. Click &quot;Save &amp; Publish&quot; to create the first snapshot.
              </p>
            ) : (
              versions.map((v, idx) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        Version #{v.versionNo}
                      </span>
                      {idx === 0 && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          Current
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {new Date(v.createdAt).toLocaleString()}
                      {v.title ? ` · ${v.title}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={idx === 0 || restoringVersion !== null}
                    onClick={() => void handleRestoreVersion(v.versionNo)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:opacity-40 transition"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{restoringVersion === v.versionNo ? "Restoring…" : "Restore"}</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmAction !== null}
        onOpenChange={(open) => !open && setConfirmAction(null)}
        title={confirmAction?.title ?? ""}
        description={confirmAction?.description}
        confirmLabel={confirmAction?.confirmLabel}
        variant={confirmAction?.variant}
        onConfirm={async () => {
          if (confirmAction) {
            await confirmAction.onConfirm();
          }
        }}
      />
    </div>
  );
}

{/* ================= RICH FORMATTING TOOLBAR ================= */}
function RichFormattingToolbar() {
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const savedRangeRef = useRef<Range | null>(null);

  const exec = (command: string, value: string | undefined = undefined) => {
    document.execCommand(command, false, value);
  };

  const insertLink = () => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      savedRangeRef.current = selection.getRangeAt(0).cloneRange();
    } else {
      savedRangeRef.current = null;
    }
    setLinkDialogOpen(true);
  };

  return (
    <>
      <PromptDialog
        open={linkDialogOpen}
        onOpenChange={setLinkDialogOpen}
        title="Insert Hyperlink"
        description="Enter the destination URL for the selected text."
        label="Destination URL"
        placeholder="e.g. https://... or /services"
        confirmLabel="Insert Link"
        validate={(val) => (!val ? "Please enter a destination URL." : null)}
        onSubmit={(url) => {
          if (savedRangeRef.current) {
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(savedRangeRef.current);
          }
          exec("createLink", url);
        }}
      />
      <div className="flex flex-wrap items-center gap-1 text-slate-600">
      <button
        type="button"
        title="Bold (Ctrl+B)"
        onClick={() => exec("bold")}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <Bold className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Italic (Ctrl+I)"
        onClick={() => exec("italic")}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <Italic className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Underline (Ctrl+U)"
        onClick={() => exec("underline")}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <Underline className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Strikethrough"
        onClick={() => exec("strikeThrough")}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <Strikethrough className="h-4 w-4" />
      </button>

      <span className="mx-1 h-4 w-[1px] bg-slate-200" />

      <button
        type="button"
        title="Align Left"
        onClick={() => exec("justifyLeft")}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <AlignLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Align Center"
        onClick={() => exec("justifyCenter")}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <AlignCenter className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Align Right"
        onClick={() => exec("justifyRight")}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <AlignRight className="h-4 w-4" />
      </button>

      <span className="mx-1 h-4 w-[1px] bg-slate-200" />

      <button
        type="button"
        title="Bullet List"
        onClick={() => exec("insertUnorderedList")}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <List className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Numbered List"
        onClick={() => exec("insertOrderedList")}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <ListOrdered className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Insert Hyperlink"
        onClick={insertLink}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <LinkIcon className="h-4 w-4 text-blue-600" />
      </button>
      <button
        type="button"
        title="Clear Formatting"
        onClick={() => exec("removeFormat")}
        className="rounded-lg p-1.5 hover:bg-slate-100 transition"
      >
        <RemoveFormatting className="h-4 w-4 text-rose-500" />
      </button>
    </div>
    </>
  );
}
