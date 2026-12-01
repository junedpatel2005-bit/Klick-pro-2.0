"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRealtimeRefresh } from "@/lib/use-realtime-refresh";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Factory,
  FolderPlus,
  FolderTree,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Home,
  Layers3,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { AdminPagination } from "@/components/admin/AdminPagination";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

type Segment =
  | "RESIDENTIAL"
  | "COMMERCIAL"
  | "INDUSTRIAL"
  | "HEALTH_CARE"
  | "PERSONAL_CARE"
  | "EDUCATION";

type Service = {
  id: number;
  name: string;
  slug: string;
  description: string;
  iconName: string;
  segment?: Segment;
  parentId: number | null;
  sortOrder: number;
  jobCount?: number;
};

type Job = {
  id: number;
  jobToken?: string;
  title: string | null;
  description: string | null;
  category: string | null;
  status: string;
  budgetMin: number | null;
  budgetMax: number | null;
  locationLabel: string | null;
  createdAt: string;
};

const domainConfigs: Record<
  Segment,
  {
    label: string;
    icon: typeof Home;
  }
> = {
  RESIDENTIAL: { label: "Residential", icon: Home },
  COMMERCIAL: { label: "Commercial", icon: Building2 },
  INDUSTRIAL: { label: "Industrial", icon: Factory },
  HEALTH_CARE: { label: "Health Care", icon: HeartPulse },
  PERSONAL_CARE: { label: "Personal Care", icon: HeartHandshake },
  EDUCATION: { label: "Education", icon: GraduationCap },
};

const PAGE_SIZE = 12;

export default function AdminServicesPage() {
  const [services, setServices] = useState<Service[]>([]);
  const [selectedParentId, setSelectedParentId] = useState<number | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [categorySearch, setCategorySearch] = useState("");
  const [subcategorySearch, setSubcategorySearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createLevel, setCreateLevel] = useState<"PARENT" | "CATEGORY" | "SUBCATEGORY">("CATEGORY");
  const [createForm, setCreateForm] = useState({
    name: "",
    description: "",
    segment: "RESIDENTIAL" as Segment,
    parentId: null as number | null,
  });

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [editForm, setEditForm] = useState({ name: "", description: "" });

  const [jobsModalOpen, setJobsModalOpen] = useState(false);
  const [jobsService, setJobsService] = useState<Service | null>(null);
  const [categoryJobs, setCategoryJobs] = useState<Job[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [deletingService, setDeletingService] = useState<{
    service: Service;
    levelLabel: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [categoryPage, setCategoryPage] = useState(1);
  const [jobsPage, setJobsPage] = useState(1);

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/admin/services", { cache: "no-store" });
      const data = (await response.json()) as { services?: Service[]; error?: string };
      if (!response.ok || !data.services) throw new Error(data.error ?? "Could not load services.");
      setServices(data.services);

      // Auto-select first parent and category on initial load when none chosen yet
      const rootParents = data.services.filter((s) => s.parentId === null);
      const firstParent = rootParents[0];
      if (firstParent) {
        setSelectedParentId((prev) => prev ?? firstParent.id);
        const firstCats = data.services.filter((s) => s.parentId === firstParent.id);
        const firstCat = firstCats[0];
        if (firstCat) {
          setSelectedCategoryId((prev) => prev ?? firstCat.id);
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load services.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useRealtimeRefresh(
    ["servio:notification", "servio:admin-overview-update", "servio:settings-update"],
    () => void load(),
  );

  // Level 1: Parent Domains (parentId === null)
  const parents = useMemo(() => services.filter((item) => item.parentId === null), [services]);

  // Children lookup map: parentId -> children list
  const childrenByParentId = useMemo(() => {
    const map = new Map<number, Service[]>();
    for (const item of services) {
      if (item.parentId !== null) {
        const list = map.get(item.parentId) ?? [];
        list.push(item);
        map.set(item.parentId, list);
      }
    }
    return map;
  }, [services]);

  const activeParent = useMemo(() => {
    if (!selectedParentId && parents.length > 0) return parents[0] ?? null;
    return parents.find((p) => p.id === selectedParentId) ?? parents[0] ?? null;
  }, [parents, selectedParentId]);

  // Level 2: Categories under Active Parent
  const totalDomainCategories = useMemo(
    () => (activeParent ? (childrenByParentId.get(activeParent.id) ?? []).length : 0),
    [activeParent, childrenByParentId],
  );

  const activeCategories = useMemo(() => {
    if (!activeParent) return [];
    const list = childrenByParentId.get(activeParent.id) ?? [];
    if (!categorySearch.trim()) return list;
    const q = categorySearch.toLowerCase();
    return list.filter(
      (cat) => cat.name.toLowerCase().includes(q) || cat.slug.toLowerCase().includes(q),
    );
  }, [activeParent, categorySearch, childrenByParentId]);

  useEffect(() => {
    setCategoryPage(1);
  }, [activeParent, categorySearch]);

  useEffect(() => {
    setJobsPage(1);
  }, [jobsService]);

  const totalCategoryPages = Math.max(1, Math.ceil(activeCategories.length / PAGE_SIZE));
  const safeCategoryPage = Math.min(categoryPage, totalCategoryPages);

  const paginatedCategories = useMemo(() => {
    const start = (safeCategoryPage - 1) * PAGE_SIZE;
    return activeCategories.slice(start, start + PAGE_SIZE);
  }, [activeCategories, safeCategoryPage]);

  const paginatedJobs = useMemo(() => {
    const start = (jobsPage - 1) * PAGE_SIZE;
    return categoryJobs.slice(start, start + PAGE_SIZE);
  }, [categoryJobs, jobsPage]);

  // Level 2 active selection
  const activeCategory = useMemo(() => {
    if (selectedCategoryId) {
      const found = services.find((s) => s.id === selectedCategoryId);
      if (found && found.parentId === activeParent?.id) return found;
    }
    return activeCategories[0] ?? null;
  }, [activeCategories, activeParent, selectedCategoryId, services]);

  // Level 3: Subcategories under Active Category
  const totalCategorySubcategories = useMemo(
    () => (activeCategory ? (childrenByParentId.get(activeCategory.id) ?? []).length : 0),
    [activeCategory, childrenByParentId],
  );

  const activeSubcategories = useMemo(() => {
    if (!activeCategory) return [];
    const list = childrenByParentId.get(activeCategory.id) ?? [];
    if (!subcategorySearch.trim()) return list;
    const q = subcategorySearch.toLowerCase();
    return list.filter(
      (sub) => sub.name.toLowerCase().includes(q) || sub.slug.toLowerCase().includes(q),
    );
  }, [activeCategory, childrenByParentId, subcategorySearch]);

  // Overall catalog totals for header summary
  const catalogTotals = useMemo(() => {
    let categoryCount = 0;
    let subcategoryCount = 0;
    for (const parent of parents) {
      const cats = childrenByParentId.get(parent.id) ?? [];
      categoryCount += cats.length;
      for (const cat of cats) {
        subcategoryCount += (childrenByParentId.get(cat.id) ?? []).length;
      }
    }
    return { domains: parents.length, categories: categoryCount, subcategories: subcategoryCount };
  }, [parents, childrenByParentId]);

  const activeDomainSegment = activeParent?.segment ?? "RESIDENTIAL";
  const ActiveDomainIcon = domainConfigs[activeDomainSegment]?.icon ?? Wrench;

  const handleSelectParent = (parentId: number) => {
    setSelectedParentId(parentId);
    const cats = childrenByParentId.get(parentId) ?? [];
    setSelectedCategoryId(cats[0]?.id ?? null);
    setCategorySearch("");
    setSubcategorySearch("");
  };

  const openCreateModal = (
    level: "PARENT" | "CATEGORY" | "SUBCATEGORY",
    targetParentId?: number,
  ) => {
    setCreateLevel(level);

    if (level === "PARENT") {
      setCreateForm({
        name: "",
        description: "",
        segment: "RESIDENTIAL",
        parentId: null,
      });
    } else if (level === "CATEGORY") {
      const pid = targetParentId ?? activeParent?.id ?? parents[0]?.id ?? null;
      const p = parents.find((item) => item.id === pid);
      setCreateForm({
        name: "",
        description: "",
        segment: p?.segment ?? "RESIDENTIAL",
        parentId: pid,
      });
    } else {
      const cid = targetParentId ?? activeCategory?.id ?? activeCategories[0]?.id ?? null;
      const cat = services.find((s) => s.id === cid);
      setCreateForm({
        name: "",
        description: "",
        segment: cat?.segment ?? "RESIDENTIAL",
        parentId: cid,
      });
    }

    setCreateModalOpen(true);
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!createForm.name.trim()) {
      toast.error("Please enter a name.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/v1/admin/services", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(createForm),
      });
      const data = (await response.json()) as { service?: Service; error?: string };
      if (!response.ok || !data.service) throw new Error(data.error ?? "Could not create service.");

      const created = data.service;
      setServices((prev) => [...prev, { ...created, jobCount: 0 }]);
      setCreateModalOpen(false);

      if (createLevel === "CATEGORY") {
        setSelectedCategoryId(created.id);
      }

      const label =
        createLevel === "PARENT"
          ? "Parent Domain"
          : createLevel === "CATEGORY"
            ? "Category"
            : "Subcategory";
      toast.success(`${label} "${created.name}" created.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Creation failed.");
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (service: Service) => {
    setEditingService(service);
    setEditForm({
      name: service.name,
      description: service.description ?? "",
    });
    setEditModalOpen(true);
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingService || !editForm.name.trim()) return;

    setSaving(true);
    try {
      const response = await fetch(`/api/v1/admin/services?id=${editingService.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const data = (await response.json()) as { service?: Service; error?: string };
      if (!response.ok || !data.service) throw new Error(data.error ?? "Could not update service.");

      const updated = data.service;
      setServices((prev) =>
        prev.map((item) =>
          item.id === updated.id ? { ...updated, jobCount: item.jobCount } : item,
        ),
      );
      setEditModalOpen(false);
      toast.success("Service updated.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Update failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (service: Service, levelLabel: string) => {
    setDeletingService({ service, levelLabel });
  };

  const confirmDeleteService = async () => {
    if (!deletingService) return;
    const { service } = deletingService;
    setDeleting(true);
    try {
      const response = await fetch(`/api/v1/admin/services?id=${service.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not delete service.");

      const toDelete = new Set<number>([service.id]);
      let added = true;
      while (added) {
        added = false;
        for (const s of services) {
          if (s.parentId !== null && toDelete.has(s.parentId) && !toDelete.has(s.id)) {
            toDelete.add(s.id);
            added = true;
          }
        }
      }

      setServices((prev) => prev.filter((item) => !toDelete.has(item.id)));
      toast.success(`"${service.name}" deleted.`);
      setDeletingService(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setDeleting(false);
    }
  };

  const openJobsModal = async (service: Service) => {
    setJobsService(service);
    setJobsModalOpen(true);
    setJobsLoading(true);
    try {
      const response = await fetch(`/api/v1/admin/services?categoryId=${service.id}`, {
        cache: "no-store",
      });
      const data = (await response.json()) as { jobs?: Job[] };
      setCategoryJobs(data.jobs ?? []);
    } catch {
      toast.error("Failed to load jobs.");
    } finally {
      setJobsLoading(false);
    }
  };

  const categoryStartIdx = activeCategories.length === 0 ? 0 : (safeCategoryPage - 1) * PAGE_SIZE + 1;
  const categoryEndIdx = Math.min(safeCategoryPage * PAGE_SIZE, activeCategories.length);

  return (
    <div className="space-y-6 pb-8">
      {/* Page Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Service Catalog
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Organize marketplace domains, categories, and service subcategories
            {!loading && (
              <span className="ml-2 text-xs text-slate-400 tabular-nums">
                · {catalogTotals.domains} domains · {catalogTotals.categories} categories ·{" "}
                {catalogTotals.subcategories} subcategories
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => openCreateModal("CATEGORY", activeParent?.id)}
            className="h-9 gap-1.5 rounded-lg border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FolderPlus className="h-4 w-4 text-slate-500" strokeWidth={1.75} />
            New category
          </Button>
          <Button
            type="button"
            onClick={() => openCreateModal("SUBCATEGORY", activeCategory?.id)}
            className="h-9 gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            New subcategory
          </Button>
        </div>
      </header>

      {/* Level 1: Uniform Domain Switcher Grid */}
      <section aria-label="Service domains">
        <div
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
          role="tablist"
          aria-label="Service domains"
        >
          {parents.map((parent) => {
            const pCats = childrenByParentId.get(parent.id) ?? [];
            const pSubCount = pCats.reduce(
              (acc, cat) => acc + (childrenByParentId.get(cat.id)?.length ?? 0),
              0,
            );
            const pJobCount = pCats.reduce((acc, cat) => {
              const subs = childrenByParentId.get(cat.id) ?? [];
              return (
                acc + (cat.jobCount ?? 0) + subs.reduce((sAcc, s) => sAcc + (s.jobCount ?? 0), 0)
              );
            }, parent.jobCount ?? 0);

            const domainSegment = parent.segment ?? "RESIDENTIAL";
            const domainMeta = domainConfigs[domainSegment] ?? domainConfigs.RESIDENTIAL;
            const DomainIcon = domainMeta.icon;
            const isSelected = activeParent?.id === parent.id;

            return (
              <button
                key={parent.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleSelectParent(parent.id)}
                className={`group flex items-center gap-3.5 rounded-xl border p-4 text-left transition-colors duration-150 ${
                  isSelected
                    ? "border-indigo-600 bg-indigo-50/40 shadow-2xs"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60"
                }`}
              >
                <div
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg border transition-colors ${
                    isSelected
                      ? "border-indigo-200 bg-indigo-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-600 group-hover:bg-white"
                  }`}
                >
                  <DomainIcon className="h-4 w-4" strokeWidth={1.75} />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {parent.name}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                        pJobCount > 0
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          pJobCount > 0 ? "bg-emerald-500" : "bg-slate-400"
                        }`}
                      />
                      {pJobCount} {pJobCount === 1 ? "job" : "jobs"}
                    </span>
                  </div>

                  <p className="mt-1 truncate text-xs text-slate-500 tabular-nums">
                    {pCats.length} {pCats.length === 1 ? "category" : "categories"} · {pSubCount}{" "}
                    {pSubCount === 1 ? "subcategory" : "subcategories"}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Level 2 & 3: Master-Detail Taxonomy Explorer */}
      <section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left Column: Level 2 Categories (4 cols) */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-4">
          <div className="space-y-3 border-b border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderTree className="h-4 w-4 text-slate-500" strokeWidth={1.75} />
                <h2 className="text-sm font-semibold text-slate-900">
                  Categories{" "}
                  <span className="font-normal text-slate-500 tabular-nums">
                    ({totalDomainCategories})
                  </span>
                </h2>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => openCreateModal("CATEGORY", activeParent?.id)}
                className="h-7 gap-1 rounded-md px-2 text-xs font-medium text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                Add
              </Button>
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                strokeWidth={1.75}
              />
              <Input
                value={categorySearch}
                onChange={(e) => setCategorySearch(e.target.value)}
                placeholder="Search categories"
                className="h-9 rounded-lg border-slate-200 bg-slate-50/70 pl-8 pr-8 text-xs placeholder:text-slate-400 focus:bg-white"
              />
              {categorySearch && (
                <button
                  type="button"
                  onClick={() => setCategorySearch("")}
                  aria-label="Clear category search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {loading ? (
              <div className="space-y-2 p-4">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : activeCategories.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-xs text-slate-500">
                  {categorySearch ? `No categories matching "${categorySearch}"` : "No categories yet"}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openCreateModal("CATEGORY", activeParent?.id)}
                  className="mt-3 h-8 rounded-lg text-xs"
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add category
                </Button>
              </div>
            ) : (
              paginatedCategories.map((cat) => {
                const subCount = childrenByParentId.get(cat.id)?.length ?? 0;
                const isSelected = activeCategory?.id === cat.id;

                return (
                  <div
                    key={cat.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedCategoryId(cat.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedCategoryId(cat.id);
                      }
                    }}
                    className={`group flex cursor-pointer items-center justify-between gap-2 border-l-2 px-4 py-3 transition-colors ${
                      isSelected
                        ? "border-indigo-600 bg-indigo-50/50"
                        : "border-transparent hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-xs ${
                          isSelected ? "font-semibold text-indigo-950" : "font-medium text-slate-800"
                        }`}
                      >
                        {cat.name}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                        /{cat.slug}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                          isSelected
                            ? "bg-indigo-100 text-indigo-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {subCount}
                      </span>

                      <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(cat);
                          }}
                          className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-indigo-600"
                          aria-label={`Edit ${cat.name}`}
                          title="Edit category"
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(cat, "Category");
                          }}
                          className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Delete ${cat.name}`}
                          title="Delete category"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>

                      <ChevronRight
                        className={`h-3.5 w-3.5 ${
                          isSelected ? "text-indigo-600" : "text-slate-300"
                        }`}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {activeCategories.length > PAGE_SIZE && (
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
              <span className="tabular-nums">
                {categoryStartIdx}–{categoryEndIdx} of {activeCategories.length}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCategoryPage((p) => Math.max(1, p - 1))}
                  disabled={safeCategoryPage <= 1}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Previous categories page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                {Array.from({ length: totalCategoryPages }, (_, idx) => idx + 1).map((pageNum) => (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setCategoryPage(pageNum)}
                    className={`h-7 min-w-7 rounded-md px-2 text-xs font-medium tabular-nums transition-colors ${
                      safeCategoryPage === pageNum
                        ? "bg-indigo-600 text-white"
                        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {pageNum}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCategoryPage((p) => Math.min(totalCategoryPages, p + 1))}
                  disabled={safeCategoryPage >= totalCategoryPages}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Next categories page"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Category Inspector & Subcategory Cards (8 cols) */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-8">
          {activeCategory ? (
            <div>
              {/* Inspector Header */}
              <div className="border-b border-slate-200 p-5 sm:p-6">
                {/* Quiet Breadcrumb Trail */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span>{activeParent?.name ?? "Catalog"}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-medium text-slate-700">{activeCategory.name}</span>
                  <span className="ml-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-500">
                    /{activeCategory.slug}
                  </span>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 tabular-nums">
                    {totalCategorySubcategories}{" "}
                    {totalCategorySubcategories === 1 ? "subcategory" : "subcategories"}
                  </span>
                </div>

                {/* Title + Single-Line Actions Row */}
                <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900">
                      {activeCategory.name}
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-500">
                      {activeCategory.description ||
                        "Manage actionable subcategories listed under this category"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openJobsModal(activeCategory)}
                      className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          (activeCategory.jobCount ?? 0) > 0 ? "bg-emerald-500" : "bg-slate-300"
                        }`}
                      />
                      <span className="tabular-nums">
                        {activeCategory.jobCount ?? 0}{" "}
                        {(activeCategory.jobCount ?? 0) === 1 ? "tagged job" : "tagged jobs"}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.75} />
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(activeCategory)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                      title="Edit category"
                      aria-label={`Edit ${activeCategory.name}`}
                    >
                      <Pencil className="h-4 w-4" strokeWidth={1.75} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(activeCategory, "Category")}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete category"
                      aria-label={`Delete ${activeCategory.name}`}
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>

                    <Button
                      type="button"
                      onClick={() => openCreateModal("SUBCATEGORY", activeCategory.id)}
                      className="h-9 gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      <Plus className="h-4 w-4" strokeWidth={1.75} />
                      Add subcategory
                    </Button>
                  </div>
                </div>

                {/* Subcategory Filter Bar */}
                <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative w-full sm:max-w-xs">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      strokeWidth={1.75}
                    />
                    <Input
                      value={subcategorySearch}
                      onChange={(e) => setSubcategorySearch(e.target.value)}
                      placeholder="Filter subcategories"
                      className="h-9 rounded-lg border-slate-200 bg-slate-50/70 pl-8 pr-8 text-xs placeholder:text-slate-400 focus:bg-white"
                    />
                    {subcategorySearch && (
                      <button
                        type="button"
                        onClick={() => setSubcategorySearch("")}
                        aria-label="Clear subcategory filter"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-500 tabular-nums">
                    Showing {activeSubcategories.length} of {totalCategorySubcategories}{" "}
                    {totalCategorySubcategories === 1 ? "subcategory" : "subcategories"}
                  </p>
                </div>
              </div>

              {/* Subcategories Grid (2 spacious columns so full titles never clip) */}
              <div className="p-5 sm:p-6">
                {activeSubcategories.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-10 text-center">
                    <Layers3 className="mx-auto h-8 w-8 text-slate-300" strokeWidth={1.5} />
                    <p className="mt-3 text-sm font-medium text-slate-700">
                      {subcategorySearch
                        ? `No subcategories match "${subcategorySearch}"`
                        : `No subcategories added to "${activeCategory.name}" yet`}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Create an actionable service item so clients and professionals can select it.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openCreateModal("SUBCATEGORY", activeCategory.id)}
                      className="mt-4 h-9 rounded-lg text-xs font-medium"
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                      Create first subcategory
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    {activeSubcategories.map((sub) => (
                      <div
                        key={sub.id}
                        className="group flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-indigo-300 hover:bg-slate-50/40"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex min-w-0 flex-1 items-start gap-3">
                              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors group-hover:border-indigo-200 group-hover:bg-indigo-50 group-hover:text-indigo-600">
                                <ActiveDomainIcon className="h-4 w-4" strokeWidth={1.75} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <h3 className="text-sm font-semibold leading-snug text-slate-900">
                                  {sub.name}
                                </h3>
                                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                                  /{sub.slug}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(sub)}
                                className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-indigo-600"
                                title="Edit subcategory"
                                aria-label={`Edit ${sub.name}`}
                              >
                                <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(sub, "Subcategory")}
                                className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                                title="Delete subcategory"
                                aria-label={`Delete ${sub.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                            </div>
                          </div>

                          {sub.description && (
                            <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-500">
                              {sub.description}
                            </p>
                          )}
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                          <button
                            type="button"
                            onClick={() => openJobsModal(sub)}
                            className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors hover:text-indigo-600"
                          >
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums">
                              {sub.jobCount ?? 0}
                            </span>
                            <span>{sub.jobCount === 1 ? "job" : "jobs"}</span>
                            <ExternalLink className="h-3 w-3 text-slate-400" strokeWidth={1.75} />
                          </button>

                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            Active
                          </span>
                        </div>
                      </div>
                    ))}

                    {/* Inline Add Subcategory Tile */}
                    <button
                      type="button"
                      onClick={() => openCreateModal("SUBCATEGORY", activeCategory.id)}
                      className="flex min-h-32 h-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/40 p-4 text-xs font-medium text-slate-500 transition-colors hover:border-indigo-400 hover:bg-indigo-50/30 hover:text-indigo-600"
                    >
                      <span className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500">
                        <Plus className="h-4 w-4" strokeWidth={1.75} />
                      </span>
                      <span>Add subcategory</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-16 text-center">
              <FolderTree className="mx-auto h-10 w-10 text-slate-300" strokeWidth={1.5} />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Select a category on the left
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Choose any category from the directory to inspect and manage its subcategories.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Modal: Create Category / Subcategory */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {createLevel === "PARENT"
                ? "Create parent domain"
                : createLevel === "CATEGORY"
                  ? "Create category"
                  : "Create subcategory"}
            </DialogTitle>
            <DialogDescription>
              {createLevel === "PARENT"
                ? "Add a top-level root domain (Level 1)."
                : createLevel === "CATEGORY"
                  ? "Add a main category under a parent domain (Level 2)."
                  : "Add a specific actionable subcategory under a category (Level 3)."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-4 pt-2">
            <div>
              <label className="text-xs font-medium text-slate-700">
                {createLevel === "PARENT"
                  ? "Parent domain name"
                  : createLevel === "CATEGORY"
                    ? "Category name"
                    : "Subcategory name"}{" "}
                *
              </label>
              <Input
                required
                value={createForm.name}
                onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                placeholder={
                  createLevel === "PARENT"
                    ? "e.g. Special Events"
                    : createLevel === "CATEGORY"
                      ? "e.g. Solar Energy Services"
                      : "e.g. Solar Panel Cleaning"
                }
                className="mt-1.5 rounded-lg"
              />
            </div>

            {createLevel === "CATEGORY" && (
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Assign to parent domain *
                </label>
                <select
                  value={createForm.parentId ?? ""}
                  onChange={(e) => {
                    const pid = Number(e.target.value) || null;
                    const p = parents.find((t) => t.id === pid);
                    setCreateForm({
                      ...createForm,
                      parentId: pid,
                      segment: p?.segment ?? createForm.segment,
                    });
                  }}
                  className="mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs font-medium focus:outline-hidden"
                >
                  {parents.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {createLevel === "SUBCATEGORY" && (
              <div>
                <label className="text-xs font-medium text-slate-700">Assign to category *</label>
                <select
                  value={createForm.parentId ?? ""}
                  onChange={(e) => {
                    const pid = Number(e.target.value) || null;
                    const cat = services.find((t) => t.id === pid);
                    setCreateForm({
                      ...createForm,
                      parentId: pid,
                      segment: cat?.segment ?? createForm.segment,
                    });
                  }}
                  className="mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs font-medium focus:outline-hidden"
                >
                  {activeCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {createLevel === "PARENT" && (
              <div>
                <label className="text-xs font-medium text-slate-700">Marketplace domain</label>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1">
                  {(["RESIDENTIAL", "COMMERCIAL", "INDUSTRIAL"] as Segment[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setCreateForm({ ...createForm, segment: s })}
                      className={`flex items-center justify-center rounded-md py-1.5 text-xs font-medium transition-colors ${
                        createForm.segment === s
                          ? "bg-white text-indigo-600 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {s[0] + s.slice(1).toLowerCase()}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-slate-700">Description (optional)</label>
              <textarea
                value={createForm.description}
                onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                placeholder="Brief summary of services included under this item"
                rows={3}
                className="mt-1.5 w-full rounded-lg border border-input bg-background p-3 text-xs focus:outline-hidden"
              />
            </div>

            <DialogFooter className="mt-4 flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-indigo-600 text-white hover:bg-indigo-500"
              >
                {saving ? "Creating…" : "Create service"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Edit Service */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit: {editingService?.name}</DialogTitle>
            <DialogDescription>
              Update the name and public description for this service.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEditSubmit} className="space-y-4 pt-2">
            <div>
              <label className="text-xs font-medium text-slate-700">Name *</label>
              <Input
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="mt-1.5 rounded-lg"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-700">Description</label>
              <textarea
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                rows={3}
                className="mt-1.5 w-full rounded-lg border border-input bg-background p-3 text-xs focus:outline-hidden"
              />
            </div>

            <DialogFooter className="mt-4 flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setEditModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-indigo-600 text-white hover:bg-indigo-500"
              >
                {saving ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: View Assigned Jobs */}
      <Dialog open={jobsModalOpen} onOpenChange={setJobsModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-indigo-600" strokeWidth={1.75} />
              <span>Jobs in &ldquo;{jobsService?.name}&rdquo;</span>
            </DialogTitle>
            <DialogDescription>
              Live marketplace jobs currently categorized under this service.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-3 max-h-96 space-y-2.5 overflow-y-auto pr-1">
            {jobsLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : categoryJobs.length === 0 ? (
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-8 text-center">
                <p className="text-sm font-medium text-slate-700">No jobs tagged yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  When clients post jobs under this category, they will appear here.
                </p>
              </div>
            ) : (
              paginatedJobs.map((job) => (
                <a
                  key={job.id}
                  href={`/job/${job.jobToken ?? job.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="group block rounded-xl border border-slate-200 bg-white p-3.5 transition-colors hover:border-indigo-300 hover:bg-slate-50/50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-900 transition-colors group-hover:text-indigo-600">
                        {job.title || "Untitled Job"}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
                        {job.description || "No description provided"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
                      {job.status}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>{job.locationLabel ?? "Location pending"}</span>
                    <span>
                      {job.budgetMin || job.budgetMax
                        ? `₹${job.budgetMin?.toLocaleString("en-IN") ?? 0} – ₹${job.budgetMax?.toLocaleString("en-IN") ?? "Open"}`
                        : "Budget not specified"}
                    </span>
                  </div>
                </a>
              ))
            )}
          </div>

          {categoryJobs.length > 0 && (
            <AdminPagination
              currentPage={jobsPage}
              totalItems={categoryJobs.length}
              pageSize={PAGE_SIZE}
              onPageChange={setJobsPage}
            />
          )}

          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setJobsModalOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deletingService !== null}
        onOpenChange={(open) => !open && setDeletingService(null)}
        title={
          deletingService
            ? `Delete ${deletingService.levelLabel} "${deletingService.service.name}"?`
            : ""
        }
        description="This will permanently remove this service and all nested services under it."
        confirmLabel="Delete"
        variant="destructive"
        loading={deleting}
        onConfirm={confirmDeleteService}
      />
    </div>
  );
}
