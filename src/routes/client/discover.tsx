"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
const ProfessionalDiscoveryMap = dynamic(() => import("@/components/ProfessionalDiscoveryMap"), {
  ssr: false,
});
const ProfessionalsPreviewMap = dynamic(() => import("@/components/ProfessionalsPreviewMap"), {
  ssr: false,
});
import { ProCard } from "@/components/ProCard";
import Skeleton from "react-loading-skeleton";
import type { MarketplaceCategory, MarketplaceProfessional } from "@/lib/types/marketplace";
import type { ProfessionalDiscoveryResponse } from "@/lib/types/professional-discovery";
import { Home, LocateFixed, Map, SlidersHorizontal, Search, Heart, ChevronDown, X } from "lucide-react";
import { ServiceTypeDropdown } from "@/components/ServiceTypeDropdown";
import { CityAutocompleteInput } from "@/components/CityAutocompleteInput";
import { FilterSection } from "@/components/FilterSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { getAllStates, getCitiesByState } from "@/lib/india-locations";
import { getCityCoordinates } from "@/lib/city-coordinates";
import { PaginationControl } from "@/components/ui/pagination-control";
import { capitalizeWords, cn } from "@/lib/utils";

const PAGE_SIZE = 12;
const segmentOptions: [string, string][] = [
  ["RESIDENTIAL", "Residential"],
  ["COMMERCIAL", "Commercial"],
  ["INDUSTRIAL", "Industrial"],
  ["HEALTH_CARE", "Health Care"],
  ["PERSONAL_CARE", "Personal Care & Home Services"],
  ["EDUCATION", "Education"],
];

function toMarketplaceProfessional(
  professional: ProfessionalDiscoveryResponse["professionals"][number],
): MarketplaceProfessional {
  return {
    id: professional.id,
    profileToken: professional.profileToken,
    displayPoint: professional.displayPoint,
    name: professional.name,
    title: professional.title,
    avatar: professional.avatarUrl,
    rating: professional.rating,
    reviews: professional.reviewCount,
    hourlyRate: professional.hourlyRate,
    location: professional.location,
    availability: professional.availabilityStatus,
    verified: professional.verified,
    skills: professional.skills,
    bio: professional.bio,
    approximateDistanceKm: professional.approximateDistanceKm,
  };
}

function DiscoverContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const jobId = searchParams.get("jobId");
  const urlQueryParam = (searchParams.get("query") ?? searchParams.get("q") ?? "").trim();
  const initialSaved = searchParams.get("saved") === "true" || searchParams.get("saved") === "1";
  const [results, setResults] = useState<ProfessionalDiscoveryResponse | null>(null);
  const [categories, setCategories] = useState<MarketplaceCategory[]>([]);
  const [savedIds, setSavedIds] = useState<number[]>([]);
  const [savedLoaded, setSavedLoaded] = useState(false);
  const [showSavedOnly, setShowSavedOnly] = useState(initialSaved);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [query, setQuery] = useState(urlQueryParam);
  const [debouncedQuery, setDebouncedQuery] = useState(urlQueryParam);
  const [segment, setSegment] = useState("");
  const [parentCategoryId, setParentCategoryId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [subcategoryId, setSubcategoryId] = useState<number | null>(null);
  const [city, setCity] = useState("");
  const [debouncedCity, setDebouncedCity] = useState("");
  const [state, setState] = useState("");
  const [minRating, setMinRating] = useState<number | "">("");
  const [availability, setAvailability] = useState("");
  const [distanceKm, setDistanceKm] = useState<number | "">("");
  const [debouncedDistanceKm, setDebouncedDistanceKm] = useState<number | "">("");
  const [originLat, setOriginLat] = useState<number | null>(null);
  const [originLng, setOriginLng] = useState<number | null>(null);
  const [locationSource, setLocationSource] = useState<"gps" | "primary" | "city" | "pin" | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [selectedPoint, setSelectedPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [selectedProfessionalId, setSelectedProfessionalId] = useState<string | null>(null);
  const [sort, setSort] = useState<
    "recommended" | "rating" | "distance" | "most-reviewed" | "price"
  >("recommended");
  const [page, setPage] = useState(1);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);
  const userLocationRef = useRef<{ lat: number; lng: number } | null>(null);
  const prevUrlQueryRef = useRef(urlQueryParam);
  const debouncedQueryRef = useRef(urlQueryParam);
  const debouncedCityRef = useRef("");
  const debouncedDistanceRef = useRef<number | "">("");

  useEffect(() => {
    if (prevUrlQueryRef.current === urlQueryParam) return;
    prevUrlQueryRef.current = urlQueryParam;
    debouncedQueryRef.current = urlQueryParam;
    setQuery(urlQueryParam);
    setDebouncedQuery(urlQueryParam);
    setPage(1);
  }, [urlQueryParam]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === debouncedQueryRef.current) return;
    const t = window.setTimeout(() => {
      debouncedQueryRef.current = trimmed;
      setDebouncedQuery(trimmed);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const trimmed = city.trim();
    if (trimmed === debouncedCityRef.current) return;
    const t = window.setTimeout(() => {
      debouncedCityRef.current = trimmed;
      setDebouncedCity(trimmed);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [city]);

  useEffect(() => {
    if (distanceKm === debouncedDistanceRef.current) return;
    const t = window.setTimeout(() => {
      debouncedDistanceRef.current = distanceKm;
      setDebouncedDistanceKm(distanceKm);
      setPage(1);
    }, 200);
    return () => window.clearTimeout(t);
  }, [distanceKm]);

  useEffect(() => {
    async function loadSavedProfessionals() {
      try {
        const res = await fetch("/api/client/saved-professionals");
        if (res.ok) {
          const data = (await res.json()) as { savedIds?: number[] };
          if (Array.isArray(data.savedIds)) {
            setSavedIds(data.savedIds);
          }
        }
      } catch {
        // Silently ignore if not logged in
      } finally {
        setSavedLoaded(true);
      }
    }
    void loadSavedProfessionals();
  }, []);

  const handleToggleSave = async (proId: string | number) => {
    const numericId = Number(proId);
    if (!numericId) return;
    const isCurrentlySaved = savedIds.includes(numericId);
    // Optimistic state update
    setSavedIds((prev) =>
      isCurrentlySaved ? prev.filter((id) => id !== numericId) : [...prev, numericId],
    );

    try {
      const res = await fetch(`/api/client/saved-professionals/${numericId}`, {
        method: isCurrentlySaved ? "DELETE" : "POST",
      });

      if (!res.ok) {
        // Revert on error
        setSavedIds((prev) =>
          isCurrentlySaved ? [...prev, numericId] : prev.filter((id) => id !== numericId),
        );
        if (res.status === 401) {
          toast.error("Please sign in as a client to save professionals.", {
            action: {
              label: "Sign in",
              onClick: () =>
                router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`),
            },
          });
        } else {
          toast.error("Unable to update saved professional.");
        }
        return;
      }

      toast.success(
        isCurrentlySaved ? "Professional removed from saved." : "Professional saved to favorites!",
      );
    } catch {
      // Revert on error
      setSavedIds((prev) =>
        isCurrentlySaved ? [...prev, numericId] : prev.filter((id) => id !== numericId),
      );
      toast.error("Network error. Please try again.");
    }
  };

  const professionals = useMemo(() => {
    if (!results) return [];
    const list = results.professionals.map(toMarketplaceProfessional);
    if (showSavedOnly) {
      return list.filter((p) => savedIds.includes(Number(p.id)));
    }
    return list;
  }, [results, showSavedOnly, savedIds]);

  function requestMyLocation() {
    setSelectedProfessionalId(null);
    setSelectedPoint(null);
    setShowMap(true);
    if (!navigator.geolocation) {
      toast.error("Location is not supported in this browser.");
      return;
    }
    toast.info("Detecting your location via GPS...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCity("");
        setDebouncedCity("");
        setOriginLat(position.coords.latitude);
        setOriginLng(position.coords.longitude);
        setLocationSource("gps");
        setDistanceKm((current) => (current === "" ? 25 : current));
        setDebouncedDistanceKm((current) => (current === "" ? 25 : current));
        setShowMap(true);
        setPage(1);
        userLocationRef.current = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        toast.success("Location set to your current GPS position");
        window.requestAnimationFrame(() => {
          mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      },
      () => {
        const fallback = getCityCoordinates(city);
        if (!fallback) {
          setShowMap(false);
          toast.error("GPS access denied. Enter a city to filter by distance.");
          return;
        }
        setOriginLat(fallback.lat);
        setOriginLng(fallback.lng);
        setLocationSource("city");
        setDistanceKm((current) => (current === "" ? 25 : current));
        setDebouncedDistanceKm((current) => (current === "" ? 25 : current));
        setShowMap(true);
        setPage(1);
        userLocationRef.current = fallback;
        toast.info("GPS access not granted; using city coordinates.");
        window.requestAnimationFrame(() => {
          mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  async function requestPrimaryAddress() {
    try {
      setSelectedProfessionalId(null);
      setSelectedPoint(null);
      setShowMap(true);
      toast.info("Looking up your primary address...");
      const profileResponse = await fetch("/api/profile");
      if (!profileResponse.ok) throw new Error("Unable to load your primary address.");
      const profileData = (await profileResponse.json()) as {
        account?: { address?: string | null };
        profile?: { address?: string | null } | null;
      };
      const address = profileData.profile?.address?.trim() || profileData.account?.address?.trim();
      if (!address) {
        toast.warning("Please add a primary address to your profile first.");
        return;
      }

      const geocodeResponse = await fetch(`/api/geocode?q=${encodeURIComponent(address)}`);
      const geocodeData = (await geocodeResponse.json()) as {
        results?: { lat: number; lon: number }[];
        error?: string;
      };
      const location = geocodeData.results?.[0];
      if (!location) throw new Error(geocodeData.error ?? "Unable to find your primary address.");

      setCity("");
      setDebouncedCity("");
      setOriginLat(location.lat);
      setOriginLng(location.lon);
      setLocationSource("primary");
      setDistanceKm((current) => (current === "" ? 25 : current));
      setDebouncedDistanceKm((current) => (current === "" ? 25 : current));
      setShowMap(true);
      setPage(1);
      userLocationRef.current = { lat: location.lat, lng: location.lon };
      toast.success("Location set to your primary address");
      window.requestAnimationFrame(() => {
        mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to use your primary address.");
    }
  }

  useEffect(() => {
    const controller = new AbortController();

    async function loadCategories() {
      try {
        const response = await fetch("/api/v1/marketplace/categories", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Failed to load categories");
        setCategories((await response.json()) as MarketplaceCategory[]);
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          console.error("discover.categories.load", error);
        }
      }
    }

    void loadCategories();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!jobId || categories.length === 0) return;
    const controller = new AbortController();
    void fetch(`/api/v1/marketplace/job?id=${encodeURIComponent(jobId)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((job: { category?: string | null } | null) => {
        if (!job?.category) return;
        const target = categories.find((c) => c.name.toLowerCase() === job.category!.toLowerCase());
        if (!target) return;
        setSegment(target.segment);
        const segmentRoot = categories.find(
          (c) => c.parentId === null && c.segment === target.segment,
        );
        setParentCategoryId(segmentRoot?.id ?? null);
        if (target.parentId === null) {
          setCategoryId(null);
          setSubcategoryId(null);
        } else if (target.parentId === segmentRoot?.id) {
          setCategoryId(target.id);
          setSubcategoryId(null);
        } else {
          setCategoryId(target.parentId);
          setSubcategoryId(target.id);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [jobId, categories]);

  const savedIdsKey = showSavedOnly ? savedIds.join(",") : "";
  const savedReady = !showSavedOnly || savedLoaded;

  useEffect(() => {
    if (!savedReady) return;
    const controller = new AbortController();
    setStatus("loading");

    const params = new URLSearchParams();
    if (debouncedQuery) params.set("query", debouncedQuery);
    if (segment) params.set("segment", segment);
    if (parentCategoryId !== null) params.set("parentCategoryId", String(parentCategoryId));
    if (categoryId !== null) params.set("categoryId", String(categoryId));
    if (subcategoryId !== null) params.set("subcategoryId", String(subcategoryId));
    if (debouncedCity) params.set("city", debouncedCity);
    if (state) params.set("state", state);
    if (minRating !== "") params.set("minRating", String(minRating));
    if (availability) params.set("availability", availability);
    if (debouncedDistanceKm !== "" && originLat !== null && originLng !== null) {
      params.set("distanceKm", String(debouncedDistanceKm));
      params.set("originLat", String(originLat));
      params.set("originLng", String(originLng));
    }
    if (verifiedOnly) params.set("verified", "true");
    if (showSavedOnly) {
      if (!savedIdsKey) {
        setResults({
          professionals: [],
          total: 0,
          page: 1,
          limit: PAGE_SIZE,
          hasMore: false,
          facets: { cities: [], categories: [] },
        });
        setStatus("ready");
        return () => controller.abort();
      }
      params.set("ids", savedIdsKey);
    }
    params.set("sort", sort);
    params.set("page", String(page));
    params.set("limit", String(PAGE_SIZE));

    async function loadProfessionals() {
      try {
        const response = await fetch(`/api/v1/professionals?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Failed to load professionals");
        setResults((await response.json()) as ProfessionalDiscoveryResponse);
        setStatus("ready");
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          console.error("discover.professionals.load", error);
          setStatus("error");
        }
      }
    }

    void loadProfessionals();
    return () => controller.abort();
  }, [
    debouncedQuery,
    segment,
    parentCategoryId,
    categoryId,
    subcategoryId,
    debouncedCity,
    state,
    minRating,
    availability,
    debouncedDistanceKm,
    originLat,
    originLng,
    verifiedOnly,
    showSavedOnly,
    savedReady,
    savedIdsKey,
    sort,
    page,
  ]);

  const totalProfessionals = results?.total ?? professionals.length;
  const parentCategories = useMemo(
    () => categories.filter((item) => item.parentId === null),
    [categories],
  );
  const topCategories = useMemo(
    () =>
      parentCategoryId === null
        ? []
        : categories.filter((item) => item.parentId === parentCategoryId),
    [categories, parentCategoryId],
  );
  const selectedCategory = useMemo(
    () => categories.find((item) => item.id === categoryId) ?? null,
    [categories, categoryId],
  );
  const selectedSubcategory = useMemo(
    () => categories.find((item) => item.id === subcategoryId) ?? null,
    [categories, subcategoryId],
  );
  const dynamicStateCities = useMemo(
    () =>
      (results?.facets?.cities ?? [])
        .map((item) => capitalizeWords(item.value.trim()))
        .filter(Boolean),
    [results?.facets?.cities],
  );

  const subCategories = useMemo(
    () => (categoryId === null ? [] : categories.filter((item) => item.parentId === categoryId)),
    [categories, categoryId],
  );

  function clearAllFilters() {
    debouncedQueryRef.current = "";
    debouncedCityRef.current = "";
    debouncedDistanceRef.current = "";
    setQuery("");
    setDebouncedQuery("");
    setSegment("");
    setParentCategoryId(null);
    setCategoryId(null);
    setSubcategoryId(null);
    setCity("");
    setDebouncedCity("");
    setState("");
    setMinRating("");
    setAvailability("");
    setDistanceKm("");
    setDebouncedDistanceKm("");
    setOriginLat(null);
    setOriginLng(null);
    setLocationSource(null);
    userLocationRef.current = null;
    setShowSavedOnly(false);
    setVerifiedOnly(false);
    setPage(1);
  }

  const activeFilters = useMemo(() => {
    const items: Array<{ key: string; label: string; onClear: () => void }> = [];
    if (query.trim()) {
      items.push({
        key: "query",
        label: `Search: "${query.trim()}"`,
        onClear: () => {
          debouncedQueryRef.current = "";
          setQuery("");
          setDebouncedQuery("");
          setPage(1);
        },
      });
    }
    if (showSavedOnly) {
      items.push({
        key: "saved",
        label: "Saved professionals",
        onClear: () => {
          setShowSavedOnly(false);
          setPage(1);
        },
      });
    }
    if (segment) {
      const segLabel =
        segmentOptions.find(([id]) => id === segment)?.[1] ?? capitalizeWords(segment);
      items.push({
        key: "segment",
        label: `Service: ${segLabel}`,
        onClear: () => {
          setSegment("");
          setParentCategoryId(null);
          setCategoryId(null);
          setSubcategoryId(null);
          setPage(1);
        },
      });
    }
    if (selectedCategory) {
      items.push({
        key: "category",
        label: `Category: ${capitalizeWords(selectedCategory.name)}`,
        onClear: () => {
          setCategoryId(null);
          setSubcategoryId(null);
          setPage(1);
        },
      });
    }
    if (selectedSubcategory) {
      items.push({
        key: "subcategory",
        label: `Subcategory: ${capitalizeWords(selectedSubcategory.name)}`,
        onClear: () => {
          setSubcategoryId(null);
          setPage(1);
        },
      });
    }
    if (verifiedOnly) {
      items.push({
        key: "verified",
        label: "Verified only",
        onClear: () => {
          setVerifiedOnly(false);
          setPage(1);
        },
      });
    }
    if (state) {
      items.push({
        key: "state",
        label: `State: ${state}`,
        onClear: () => {
          setState("");
          setPage(1);
        },
      });
    }
    if (city.trim()) {
      items.push({
        key: "city",
        label: `City: ${capitalizeWords(city.trim())}`,
        onClear: () => {
          setCity("");
          setDebouncedCity("");
          if (locationSource === "city") {
            setOriginLat(null);
            setOriginLng(null);
            setLocationSource(null);
            setDistanceKm("");
            setDebouncedDistanceKm("");
            userLocationRef.current = null;
          }
          setPage(1);
        },
      });
    }
    if (originLat !== null && originLng !== null && locationSource && locationSource !== "city") {
      items.push({
        key: "location",
        label:
          locationSource === "gps"
            ? "Location: Current GPS"
            : locationSource === "primary"
              ? "Location: Primary Address"
              : "Location: Dropped Pin",
        onClear: () => {
          setOriginLat(null);
          setOriginLng(null);
          setLocationSource(null);
          setDistanceKm("");
          setDebouncedDistanceKm("");
          setSelectedProfessionalId(null);
          setSelectedPoint(null);
          userLocationRef.current = null;
          setPage(1);
        },
      });
    }
    if (distanceKm !== "") {
      items.push({
        key: "distance",
        label: `Radius: ${distanceKm} km`,
        onClear: () => {
          setDistanceKm("");
          setDebouncedDistanceKm("");
          setPage(1);
        },
      });
    }
    if (minRating !== "") {
      items.push({
        key: "minRating",
        label: `Rating: ${minRating}+ stars`,
        onClear: () => {
          setMinRating("");
          setPage(1);
        },
      });
    }
    if (availability) {
      const availLabel =
        availability === "AVAILABLE"
          ? "Available now"
          : availability === "BUSY"
            ? "Busy"
            : "Unavailable";
      items.push({
        key: "availability",
        label: `Availability: ${availLabel}`,
        onClear: () => {
          setAvailability("");
          setPage(1);
        },
      });
    }
    return items;
  }, [
    query,
    showSavedOnly,
    segment,
    selectedCategory,
    selectedSubcategory,
    verifiedOnly,
    state,
    city,
    originLat,
    originLng,
    locationSource,
    distanceKm,
    minRating,
    availability,
  ]);

  return (
    <>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Find professionals</h1>
          <p className="text-sm text-muted-foreground">
            {totalProfessionals > 0
              ? `${totalProfessionals} vetted professionals available across all categories.`
              : "Browse vetted professionals across all categories."}
          </p>
        </div>
      </div>

      {jobId && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
          <div>
            <p className="font-semibold">Choose a professional for your job</p>
            <p className="text-sm text-muted-foreground">
              When you select Hire, your job details will be included in the request.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => router.push(`/job/${jobId}`)}>
            Back to job
          </Button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <aside className="h-fit rounded-2xl border border-border bg-card p-5 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              <h2 className="text-lg font-bold tracking-tight text-foreground">Filters</h2>
              {activeFilters.length > 0 && (
                <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
                  {activeFilters.length}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={activeFilters.length === 0}
              className="text-xs font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline disabled:opacity-50"
              onClick={clearAllFilters}
            >
              Clear all
            </button>
          </div>

          <div
            className={cn(
              "mb-4 rounded-xl border p-3 transition-colors",
              showSavedOnly
                ? "border-rose-300 bg-rose-50/70 dark:border-rose-800/60 dark:bg-rose-950/30"
                : "border-border bg-muted/20 hover:border-rose-300 dark:hover:border-rose-800",
            )}
          >
            <label className="flex cursor-pointer items-center justify-between text-sm font-medium">
              <span className="flex items-center gap-2 text-foreground">
                <Heart
                  className={`h-4 w-4 ${showSavedOnly ? "fill-rose-500 text-rose-500" : "text-rose-500"}`}
                />
                Saved professionals ({savedIds.length})
              </span>
              <input
                type="checkbox"
                checked={showSavedOnly}
                onChange={(e) => {
                  setShowSavedOnly(e.target.checked);
                  setDistanceKm("");
                  setDebouncedDistanceKm("");
                  setSelectedProfessionalId(null);
                  setSelectedPoint(null);
                  setPage(1);
                }}
                className="h-4 w-4 rounded border-border accent-rose-500"
              />
            </label>
          </div>

          <FilterSection title="Service type" active={Boolean(segment || categoryId || subcategoryId)}>
            <div className="mb-2">
              <ServiceTypeDropdown
                allowAll
                value={segment}
                onChange={(nextSegment) => {
                  const parent = parentCategories.find((item) => item.segment === nextSegment);
                  setSegment(nextSegment);
                  setParentCategoryId(parent?.id ?? null);
                  setCategoryId(null);
                  setSubcategoryId(null);
                  setPage(1);
                }}
              />
            </div>
            {segment && topCategories.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="relative">
                  <select
                    value={categoryId ?? ""}
                    onChange={(e) => {
                      const val = e.target.value ? Number(e.target.value) : null;
                      setCategoryId(val);
                      setSubcategoryId(null);
                      setPage(1);
                    }}
                    className={cn(
                      "h-10 w-full appearance-none rounded-xl border bg-background px-3 pr-8 text-xs transition-colors focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary shadow-xs capitalize",
                      categoryId !== null
                        ? "border-primary/45 bg-primary/[0.04] font-semibold text-foreground"
                        : "border-input font-medium text-foreground hover:border-foreground/30",
                    )}
                  >
                    <option value="">All Categories</option>
                    {topCategories.map((item) => (
                      <option key={item.id} value={item.id}>
                        {capitalizeWords(item.name)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                </div>

                {subCategories.length > 0 && (
                  <div className="relative">
                    <select
                      value={subcategoryId ?? ""}
                      onChange={(e) => {
                        const val = e.target.value ? Number(e.target.value) : null;
                        setSubcategoryId(val);
                        setPage(1);
                      }}
                      className={cn(
                        "h-10 w-full appearance-none rounded-xl border bg-background px-3 pr-8 text-xs transition-colors focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary shadow-xs capitalize",
                        subcategoryId !== null
                          ? "border-primary/45 bg-primary/[0.04] font-semibold text-foreground"
                          : "border-input font-medium text-foreground hover:border-foreground/30",
                      )}
                    >
                      <option value="">
                        All{" "}
                        {selectedCategory?.name
                          ? capitalizeWords(selectedCategory.name)
                          : "Subcategories"}
                      </option>
                      {subCategories.map((item) => (
                        <option key={item.id} value={item.id}>
                          {capitalizeWords(item.name)}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                )}
              </div>
            )}
          </FilterSection>

          <FilterSection title="Verified only" active={verifiedOnly}>
            <label
              className={cn(
                "flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs transition-colors",
                verifiedOnly
                  ? "border-primary/45 bg-primary/[0.04] font-semibold text-foreground"
                  : "border-border/70 bg-background/60 font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <span>Verified professionals</span>
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(event) => {
                  setVerifiedOnly(event.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 rounded border-border accent-primary"
              />
            </label>
          </FilterSection>

          <FilterSection title="State & City" active={Boolean(state || city.trim())}>
            <div className="space-y-2.5">
              <div className="relative">
                <select
                  value={state}
                  onChange={(event) => {
                    const nextState = event.target.value;
                    setState(nextState);
                    if (
                      nextState &&
                      city.trim() &&
                      !getCitiesByState(nextState).some(
                        (item) => item.toLowerCase() === city.trim().toLowerCase(),
                      )
                    ) {
                      setCity("");
                      setDebouncedCity("");
                    }
                    setOriginLat(null);
                    setOriginLng(null);
                    setLocationSource(null);
                    setDistanceKm("");
                    setDebouncedDistanceKm("");
                    userLocationRef.current = null;
                    setPage(1);
                  }}
                  className={cn(
                    "h-10 w-full appearance-none rounded-xl border bg-background px-3 pr-8 text-xs transition-colors focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary shadow-xs",
                    state
                      ? "border-primary/45 bg-primary/[0.04] font-semibold text-foreground"
                      : "border-input font-medium text-foreground hover:border-foreground/30",
                  )}
                >
                  <option value="">All states</option>
                  {getAllStates().map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              </div>

              <CityAutocompleteInput
                className={cn(
                  "h-10 rounded-xl text-xs",
                  city.trim() ? "border-primary/45 bg-primary/[0.04] font-semibold text-foreground" : "",
                )}
                value={city}
                stateFilter={state}
                onStateDetect={(detected) => {
                  setState(detected);
                  setPage(1);
                }}
                extraCities={dynamicStateCities}
                onChange={(val) => {
                  setCity(val);
                  setDistanceKm("");
                  setDebouncedDistanceKm("");
                  setSelectedProfessionalId(null);
                  setSelectedPoint(null);
                  if (!val.trim()) {
                    setDebouncedCity("");
                    setOriginLat(null);
                    setOriginLng(null);
                    setLocationSource(null);
                    userLocationRef.current = null;
                    setPage(1);
                  } else {
                    const trimmed = val.trim().toLowerCase();
                    if (!state && trimmed && results?.professionals?.length) {
                      const matchedStates = Array.from(
                        new Set(
                          results.professionals
                            .map((pro) => {
                              const parts = (pro.location ?? "").split(",").map((p) => p.trim());
                              if (parts.length >= 2 && parts[0]?.toLowerCase() === trimmed) {
                                const candidateState = parts[parts.length - 1] ?? "";
                                return getAllStates().includes(candidateState) ? candidateState : "";
                              }
                              return "";
                            })
                            .filter(Boolean),
                        ),
                      );
                      if (matchedStates.length === 1) {
                        setState(matchedStates[0]!);
                      }
                    }
                    const coords = getCityCoordinates(val);
                    if (coords) {
                      setOriginLat(coords.lat);
                      setOriginLng(coords.lng);
                      setLocationSource("city");
                      userLocationRef.current = coords;
                    } else {
                      setOriginLat(null);
                      setOriginLng(null);
                      setLocationSource(null);
                      userLocationRef.current = null;
                    }
                  }
                }}
              />
            </div>
          </FilterSection>

          <FilterSection
            title="Search Radius & Distance"
            active={Boolean(distanceKm !== "" || (originLat !== null && originLng !== null))}
          >
            <div className="space-y-3">
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  variant={originLat !== null && originLng !== null && locationSource === "gps" ? "default" : "outline"}
                  size="sm"
                  className="h-9 w-full justify-center gap-2 rounded-xl text-xs font-medium transition-all shadow-xs"
                  onClick={requestMyLocation}
                >
                  <LocateFixed
                    className={`h-3.5 w-3.5 ${
                      originLat !== null && originLng !== null && locationSource === "gps"
                        ? "text-primary-foreground"
                        : "text-primary"
                    }`}
                  />
                  Current Location
                </Button>
                <Button
                  type="button"
                  variant={originLat !== null && originLng !== null && locationSource === "primary" ? "default" : "outline"}
                  size="sm"
                  className="h-9 w-full justify-center gap-2 rounded-xl text-xs font-medium transition-all shadow-xs"
                  onClick={() => void requestPrimaryAddress()}
                >
                  <Home
                    className={`h-3.5 w-3.5 ${
                      originLat !== null && originLng !== null && locationSource === "primary"
                        ? "text-primary-foreground"
                        : "text-primary"
                    }`}
                  />
                  Primary Address
                </Button>
              </div>

              {/* Active Center Indicator */}
              <div className="rounded-lg border bg-muted/40 p-2.5 text-xs">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Center:</span>
                  <span className="font-semibold text-foreground truncate max-w-[140px]">
                    {originLat !== null && originLng !== null
                      ? locationSource === "gps"
                        ? "Current Location (GPS)"
                        : locationSource === "primary"
                          ? "Primary Address"
                          : locationSource === "pin"
                            ? "Dropped Pin"
                            : city.trim()
                              ? capitalizeWords(city.trim())
                              : "Location Active"
                      : "Pick City or GPS"}
                  </span>
                </div>
              </div>

              {/* Radius Drag Slider Only */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="text-foreground">
                    Radius:{" "}
                    <span className="font-semibold text-primary">
                      {distanceKm !== "" ? `${distanceKm} km` : "Select radius"}
                    </span>
                  </span>
                  {distanceKm !== "" && (
                    <button
                      type="button"
                      className="text-[11px] font-medium text-primary hover:underline"
                      onClick={() => {
                        setDistanceKm("");
                        setDebouncedDistanceKm("");
                        setPage(1);
                      }}
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="pt-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={1}
                      max={100}
                      value={distanceKm === "" ? 25 : distanceKm}
                      onChange={(e) => {
                        setSelectedProfessionalId(null);
                        setSelectedPoint(null);
                        if (originLat === null || originLng === null) {
                          const fallback = getCityCoordinates(city);
                          if (!fallback) {
                            toast.info("Choose a city, Current Location, or Primary Address to filter by radius.", {
                              id: "discover-radius-location-required",
                            });
                            return;
                          }
                          setOriginLat(fallback.lat);
                          setOriginLng(fallback.lng);
                          setLocationSource("city");
                          userLocationRef.current = fallback;
                        }
                        setDistanceKm(Number(e.target.value));
                        setShowMap(true);
                      }}
                      className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-muted accent-primary"
                    />
                    <span className="w-14 text-right text-xs font-bold text-primary">
                      {distanceKm === "" ? "Any" : `${distanceKm} km`}
                    </span>
                  </div>
                  <div className="flex justify-between text-[10px] text-muted-foreground font-medium">
                    <span>1 km</span>
                    <span>25 km</span>
                    <span>50 km</span>
                    <span>100 km</span>
                  </div>
                </div>

                {(distanceKm !== "" || (originLat !== null && originLng !== null)) && (
                  <button
                    type="button"
                    className="pt-1 text-xs text-muted-foreground hover:text-destructive hover:underline"
                    onClick={() => {
                      setDistanceKm("");
                      setOriginLat(null);
                      setOriginLng(null);
                      setLocationSource(null);
                      setSelectedProfessionalId(null);
                      setSelectedPoint(null);
                      userLocationRef.current = null;
                      setPage(1);
                    }}
                  >
                    Clear location filter
                  </button>
                )}
              </div>
            </div>
          </FilterSection>

          <FilterSection title="Minimum rating" active={minRating !== ""}>
            <div className="space-y-1">
              {[
                { value: 4.5, label: "4.5+ stars" },
                { value: 4, label: "4+ stars" },
                { value: 3.5, label: "3.5+ stars" },
                { value: 3, label: "3+ stars" },
              ].map((option) => {
                const isSelected = minRating === option.value;
                return (
                  <label
                    key={option.value}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition-colors",
                      isSelected
                        ? "border-primary/45 bg-primary/[0.04] font-semibold text-foreground"
                        : "border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                    )}
                  >
                    <input
                      type="radio"
                      name="minRating"
                      checked={isSelected}
                      onChange={() => {
                        setMinRating(isSelected ? "" : option.value);
                        setPage(1);
                      }}
                      className="h-3.5 w-3.5 rounded border-border accent-primary"
                    />
                    <span>{option.label}</span>
                  </label>
                );
              })}
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition-colors",
                  minRating === ""
                    ? "border-border/80 bg-muted/40 font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name="minRating"
                  checked={minRating === ""}
                  onChange={() => {
                    setMinRating("");
                    setPage(1);
                  }}
                  className="h-3.5 w-3.5 rounded border-border accent-primary"
                />
                <span>Any rating</span>
              </label>
            </div>
          </FilterSection>

          <FilterSection title="Availability" active={Boolean(availability)}>
            <div className="space-y-1">
              {[
                { value: "AVAILABLE", label: "Available now" },
                { value: "BUSY", label: "Busy" },
                { value: "UNAVAILABLE", label: "Unavailable" },
              ].map((option) => {
                const isSelected = availability === option.value;
                return (
                  <label
                    key={option.value}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition-colors",
                      isSelected
                        ? "border-primary/45 bg-primary/[0.04] font-semibold text-foreground"
                        : "border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                    )}
                  >
                    <input
                      type="radio"
                      name="availability"
                      checked={isSelected}
                      onChange={() => {
                        setAvailability(isSelected ? "" : option.value);
                        setPage(1);
                      }}
                      className="h-3.5 w-3.5 rounded border-border accent-primary"
                    />
                    <span>{option.label}</span>
                  </label>
                );
              })}
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition-colors",
                  availability === ""
                    ? "border-border/80 bg-muted/40 font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name="availability"
                  checked={availability === ""}
                  onChange={() => {
                    setAvailability("");
                    setPage(1);
                  }}
                  className="h-3.5 w-3.5 rounded border-border accent-primary"
                />
                <span>Any availability</span>
              </label>
            </div>
          </FilterSection>
        </aside>

        <div>
          <div className="mb-4 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-soft">
            <div className="flex flex-wrap items-center gap-2 p-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                  }}
                  placeholder="Try 'electrician', 'plumber', 'AC repair', 'CCTV'"
                />
              </div>
              <select
                value={sort}
                onChange={(event) => {
                  const value = event.target.value as typeof sort;
                  setSort(value);
                  setPage(1);
                  if (value === "distance" && (originLat === null || originLng === null)) {
                    requestMyLocation();
                  }
                }}
                className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="recommended">Sort: Best match</option>
                <option value="rating">Top rated</option>
                <option value="most-reviewed">Most reviewed</option>
                <option value="price">Lowest price</option>
                <option value="distance">Closest</option>
              </select>
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => {
                  setShowMap((current) => {
                    const next = !current;
                    if (!current) {
                      setSelectedProfessionalId(null);
                      setSelectedPoint(null);
                      if (mapSectionRef.current) {
                        window.requestAnimationFrame(() => {
                          mapSectionRef.current?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          });
                        });
                      }
                    }
                    return next;
                  });
                }}
              >
                <Map className="h-4 w-4" /> {showMap ? "Hide map" : "View on map"}
              </Button>
              <Button
                variant={showSavedOnly ? "default" : "outline"}
                size="sm"
                className={`gap-2 transition-all ${
                  showSavedOnly
                    ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600 shadow-sm"
                    : "border-border hover:border-rose-300 hover:text-rose-600"
                }`}
                onClick={() => {
                  setShowSavedOnly((prev) => !prev);
                  setDistanceKm("");
                  setSelectedProfessionalId(null);
                  setSelectedPoint(null);
                  setPage(1);
                }}
              >
                <Heart
                  className={`h-4 w-4 transition-transform active:scale-125 ${
                    showSavedOnly
                      ? "fill-white text-white"
                      : savedIds.length > 0
                        ? "fill-rose-500 text-rose-500"
                        : ""
                  }`}
                />
                <span>Saved</span>
                {savedIds.length > 0 && (
                  <span
                    className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[11px] font-bold ${
                      showSavedOnly
                        ? "bg-white/20 text-white"
                        : "bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400"
                    }`}
                  >
                    {savedIds.length}
                  </span>
                )}
              </Button>
            </div>

            {activeFilters.length > 0 && (
              <div className="flex items-start justify-between gap-3 border-t border-border/70 bg-muted/25 px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="mr-1 text-xs font-medium text-muted-foreground whitespace-nowrap">
                    Active ({activeFilters.length}):
                  </span>
                  {activeFilters.map((item) => {
                    const colonIndex = item.label.indexOf(":");
                    const hasPrefix = colonIndex > 0;
                    const prefix = hasPrefix ? item.label.slice(0, colonIndex + 1) : null;
                    const valueText = hasPrefix ? item.label.slice(colonIndex + 1).trim() : item.label;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={item.onClear}
                        className="group inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-background px-2.5 py-1 text-xs shadow-2xs transition-colors hover:border-destructive/40 hover:bg-destructive/[0.04]"
                        title={`Remove ${item.label}`}
                      >
                        {prefix ? (
                          <span>
                            <span className="text-muted-foreground">{prefix}</span>{" "}
                            <span className="font-medium text-foreground">{valueText}</span>
                          </span>
                        ) : (
                          <span className="font-medium text-foreground">{valueText}</span>
                        )}
                        <X className="h-3 w-3 shrink-0 text-muted-foreground transition-colors group-hover:text-destructive" />
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="shrink-0 py-1 text-xs font-medium text-muted-foreground hover:text-destructive hover:underline transition-colors whitespace-nowrap"
                >
                  Clear all
                </button>
              </div>
            )}
          </div>

          {!showMap && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                setSelectedProfessionalId(null);
                setSelectedPoint(null);
                setShowMap(true);
                if (mapSectionRef.current) {
                  window.requestAnimationFrame(() => {
                    mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                  });
                }
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                event.currentTarget.click();
              }}
              className="mb-4 hidden h-40 w-full cursor-pointer overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary/10 via-card to-accent/10 p-6 shadow-soft transition-all hover:border-primary/50 hover:shadow-elevated md:block"
            >
              <div className="flex h-full items-center justify-between gap-6">
                <div className="text-left">
                  <p className="text-sm font-semibold">All professionals</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {totalProfessionals} available • Click to view on map
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Browse verified professionals across all categories
                  </p>
                </div>
                <div className="h-full w-1/2">
                  <ProfessionalsPreviewMap
                    professionals={
                      showSavedOnly
                        ? (results?.professionals ?? []).filter((item) =>
                            savedIds.includes(Number(item.id)),
                          )
                        : (results?.professionals ?? [])
                    }
                    userLocation={
                      originLat !== null && originLng !== null
                        ? { lat: originLat, lng: originLng }
                        : null
                    }
                    userRadiusKm={distanceKm !== "" ? Number(distanceKm) : null}
                  />
                </div>
              </div>
            </div>
          )}

          {showMap && (
            <div ref={mapSectionRef} className="mb-6">
              <Suspense
                fallback={
                  <div className="h-[520px] w-full overflow-hidden rounded-2xl border bg-muted animate-pulse" />
                }
              >
                <ProfessionalDiscoveryMap
                  professionals={
                    showSavedOnly
                      ? (results?.professionals ?? []).filter((item) =>
                          savedIds.includes(Number(item.id)),
                        )
                      : (results?.professionals ?? [])
                  }
                  selectedProfessionalId={selectedProfessionalId}
                  selectedPoint={selectedPoint ?? undefined}
                  userLocation={
                    originLat !== null && originLng !== null
                      ? { lat: originLat, lng: originLng }
                      : null
                  }
                  userRadiusKm={distanceKm !== "" ? Number(distanceKm) : null}
                  onClearSelected={() => {
                    setSelectedProfessionalId(null);
                    setSelectedPoint(null);
                  }}
                  onDropPin={(lat, lng) => {
                    setSelectedProfessionalId(null);
                    setSelectedPoint(null);
                    setCity("");
                    setDebouncedCity("");
                    setOriginLat(lat);
                    setOriginLng(lng);
                    setLocationSource("pin");
                    setDistanceKm((current) => (current === "" ? 25 : current));
                    setDebouncedDistanceKm((current) => (current === "" ? 25 : current));
                    userLocationRef.current = { lat, lng };
                    setPage(1);
                    toast.success("Search pin dropped on map");
                  }}
                />
              </Suspense>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Approximate location — shown for privacy</span>
                {distanceKm !== "" && originLat !== null && originLng !== null && (
                  <span>
                    Radius: <strong className="text-foreground">{distanceKm} km</strong>
                  </span>
                )}
              </div>
            </div>
          )}

          {status === "loading" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <ResultSkeleton />
              <ResultSkeleton />
              <ResultSkeleton />
              <ResultSkeleton />
            </div>
          )}
          {status === "error" && (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
              Professionals could not be loaded. Refresh the page to try again.
            </div>
          )}
          {status === "ready" &&
            professionals.length === 0 &&
            (showSavedOnly ? (
              <div className="rounded-2xl border border-border bg-card p-10 text-center shadow-soft">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-500 ring-4 ring-rose-50/50 dark:bg-rose-950/40 dark:ring-rose-950/20">
                  <Heart className="h-6 w-6 fill-rose-500 text-rose-500" />
                </div>
                <h3 className="text-base font-semibold text-foreground">
                  No saved professionals yet
                </h3>
                <p className="mt-1.5 text-sm text-muted-foreground max-w-sm mx-auto">
                  Click the heart icon on any professional's card to save them to your favorites for
                  quick access.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-5 border-border hover:border-primary/40"
                  onClick={() => setShowSavedOnly(false)}
                >
                  Browse all professionals
                </Button>
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
                No professionals match these filters yet.
              </div>
            ))}
          {status === "ready" && professionals.length > 0 && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-2">
                {professionals.map((p) => (
                  <ProCard
                    key={p.id}
                    pro={p}
                    isSaved={savedIds.includes(Number(p.id))}
                    onToggleSave={handleToggleSave}
                    onCardClick={() => router.push(`/pro/${p.profileToken ?? p.id}`)}
                    profileHref={
                      jobId
                        ? `/pro/${p.profileToken ?? p.id}?jobId=${encodeURIComponent(jobId)}`
                        : undefined
                    }
                    onShowLocation={() => {
                      const proResult = results?.professionals.find(
                        (item) => String(item.id) === String(p.id),
                      );
                      if (!proResult?.displayPoint) {
                        toast.info(`Location details for ${capitalizeWords(p.name)} are not available on the map.`);
                        return;
                      }
                      setSelectedProfessionalId(String(proResult.id));
                      setSelectedPoint(proResult.displayPoint);
                      setShowMap(true);
                      window.requestAnimationFrame(() => {
                        mapSectionRef.current?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        });
                      });
                    }}
                  />
                ))}
              </div>
              <PaginationControl
                currentPage={page}
                totalItems={results?.total ?? professionals.length}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
                className="mt-8 border-t border-border/60 pt-4"
              />
            </>
          )}
        </div>
      </div>
    </>
  );
}

export default function Discover() {
  return (
    <Suspense fallback={<ResultSkeleton />}>
      <DiscoverContent />
    </Suspense>
  );
}

function ResultSkeleton() {
  return (
    <div aria-hidden className="rounded-2xl border border-border bg-card p-5">
      <Skeleton height={18} width="38%" />
      <Skeleton className="mt-4" height={24} width="72%" />
      <Skeleton className="mt-6" height={14} count={2} />
      <Skeleton className="mt-5" height={38} borderRadius={8} />
    </div>
  );
}
