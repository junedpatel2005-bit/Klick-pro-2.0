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
import { Home, LocateFixed, Map, SlidersHorizontal, Search, Heart, ChevronDown } from "lucide-react";
import { ServiceTypeDropdown } from "@/components/ServiceTypeDropdown";
import { CityAutocompleteInput } from "@/components/CityAutocompleteInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { getAllStates, getDistrictsByState } from "@/lib/india-locations";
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
  const initialQuery = searchParams.get("query")?.trim() ?? "";
  const initialSaved = searchParams.get("saved") === "true" || searchParams.get("saved") === "1";
  const [results, setResults] = useState<ProfessionalDiscoveryResponse | null>(null);
  const [categories, setCategories] = useState<MarketplaceCategory[]>([]);
  const [savedIds, setSavedIds] = useState<number[]>([]);
  const [savedLoaded, setSavedLoaded] = useState(false);
  const [showSavedOnly, setShowSavedOnly] = useState(initialSaved);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [segment, setSegment] = useState("");
  const [parentCategoryId, setParentCategoryId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [subcategoryId, setSubcategoryId] = useState<number | null>(null);
  const [city, setCity] = useState("");
  const [debouncedCity, setDebouncedCity] = useState("");
  const [state, setState] = useState("");
  const [district, setDistrict] = useState("");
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

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedCity(city.trim()), 300);
    return () => window.clearTimeout(t);
  }, [city]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedDistanceKm(distanceKm), 200);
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
          toast.error("GPS access denied. Enter a city or district to filter by distance.");
          return;
        }
        setOriginLat(fallback.lat);
        setOriginLng(fallback.lng);
        setLocationSource("city");
        setDistanceKm((current) => (current === "" ? 25 : current));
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

  useEffect(() => {
    if (showSavedOnly && !savedLoaded) return;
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
    if (district) params.set("district", district);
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
    district,
    minRating,
    availability,
    debouncedDistanceKm,
    originLat,
    originLng,
    verifiedOnly,
    showSavedOnly,
    savedLoaded,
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
  const subCategories = useMemo(
    () => (categoryId === null ? [] : categories.filter((item) => item.parentId === categoryId)),
    [categories, categoryId],
  );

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
        <aside className="rounded-2xl border border-border/75 bg-card p-6 shadow-xs ring-1 ring-black/[0.02] dark:ring-white/[0.04] h-fit lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight text-foreground">Filters</h2>
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={() => {
                setQuery("");
                setSegment("");
                setParentCategoryId(null);
                setCategoryId(null);
                setSubcategoryId(null);
                setCity("");
                setState("");
                setDistrict("");
                setMinRating("");
                setAvailability("");
                setDistanceKm("");
                setOriginLat(null);
                setOriginLng(null);
                setLocationSource(null);
                userLocationRef.current = null;
                setShowSavedOnly(false);
                setVerifiedOnly(false);
                setPage(1);
              }}
            >
              Clear all
            </button>
          </div>

          <div className="mb-5 rounded-xl border border-border bg-background/50 px-2.5 py-2.5">
            <label className="flex items-center justify-between gap-1.5 text-xs font-medium cursor-pointer select-none">
              <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
                <Heart
                  className={`h-3.5 w-3.5 shrink-0 ${showSavedOnly ? "fill-rose-500 text-rose-500" : "text-muted-foreground"}`}
                />
                <span>Saved professionals ({savedIds.length})</span>
              </span>
              <input
                type="checkbox"
                checked={showSavedOnly}
                onChange={(e) => {
                  setShowSavedOnly(e.target.checked);
                  setDistanceKm("");
                  setSelectedProfessionalId(null);
                  setSelectedPoint(null);
                  setPage(1);
                }}
                className="h-4 w-4 shrink-0 rounded border-border accent-rose-500"
              />
            </label>
          </div>

          <FilterSection title="Service type">
            <div className="mb-3">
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
                    className="h-10 w-full appearance-none rounded-xl border border-input bg-background px-3 pr-8 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary shadow-xs capitalize"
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
                      className="h-10 w-full appearance-none rounded-xl border border-input bg-background px-3 pr-8 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary shadow-xs capitalize"
                    >
                      <option value="">All Subcategories</option>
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

          <FilterSection title="Verified only">
            <label className="flex items-center justify-between text-sm">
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

          <FilterSection title="State and district">
            <div className="space-y-2">
              <select
                value={state}
                onChange={(event) => {
                  setState(event.target.value);
                  setDistrict("");
                  setOriginLat(null);
                  setOriginLng(null);
                  setLocationSource(null);
                  setDistanceKm("");
                  userLocationRef.current = null;
                  setPage(1);
                }}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">All states</option>
                {getAllStates().map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <select
                value={district}
                onChange={(event) => {
                  setDistrict(event.target.value);
                  setOriginLat(null);
                  setOriginLng(null);
                  setLocationSource(null);
                  setDistanceKm("");
                  userLocationRef.current = null;
                  setPage(1);
                }}
                disabled={!state}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
              >
                <option value="">All districts</option>
                {(getDistrictsByState(state) ?? []).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </FilterSection>

          <FilterSection title="City">
            <CityAutocompleteInput
              className="text-sm"
              value={city}
              stateFilter={state}
              onChange={(val) => {
                setCity(val);
                setDistanceKm("");
                setSelectedProfessionalId(null);
                setSelectedPoint(null);
                if (!val.trim()) {
                  setOriginLat(null);
                  setOriginLng(null);
                  setLocationSource(null);
                  userLocationRef.current = null;
                } else {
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
                setPage(1);
              }}
              placeholder="e.g., Mumbai, Surat, Ahmedabad, Bengaluru"
            />
          </FilterSection>

          <FilterSection title="Search Radius & Distance">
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
                          const fallback = getCityCoordinates(city || district);
                          if (!fallback) {
                            toast.info("Choose a city, Current Location, or Primary Address to filter by radius.");
                            return;
                          }
                          setOriginLat(fallback.lat);
                          setOriginLng(fallback.lng);
                          setLocationSource("city");
                          userLocationRef.current = fallback;
                        }
                        setDistanceKm(Number(e.target.value));
                        setShowMap(true);
                        setPage(1);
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

          <FilterSection title="Minimum Rating">
            <div className="space-y-2">
              {[
                { value: 4.5, label: "4.5+ stars" },
                { value: 4, label: "4+ stars" },
                { value: 3.5, label: "3.5+ stars" },
                { value: 3, label: "3+ stars" },
              ].map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="minRating"
                    checked={minRating === option.value}
                    onChange={() => {
                      setMinRating(minRating === option.value ? "" : option.value);
                      setPage(1);
                    }}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span>{option.label}</span>
                </label>
              ))}
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="minRating"
                  checked={minRating === ""}
                  onChange={() => {
                    setMinRating("");
                    setPage(1);
                  }}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <span>Any rating</span>
              </label>
            </div>
          </FilterSection>

          <FilterSection title="Availability">
            <div className="space-y-2">
              {[
                { value: "AVAILABLE", label: "Available now" },
                { value: "BUSY", label: "Busy" },
                { value: "UNAVAILABLE", label: "Unavailable" },
              ].map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="availability"
                    checked={availability === option.value}
                    onChange={() => {
                      setAvailability(availability === option.value ? "" : option.value);
                      setPage(1);
                    }}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span>{option.label}</span>
                </label>
              ))}
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="availability"
                  checked={availability === ""}
                  onChange={() => {
                    setAvailability("");
                    setPage(1);
                  }}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <span>Any availability</span>
              </label>
            </div>
          </FilterSection>
        </aside>

        <div>
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3 shadow-soft">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Try 'plumber', 'react developer', 'wedding photographer'"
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

function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-border py-4 first:border-t-0 first:pt-0">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      <div className="space-y-2">{children}</div>
    </div>
  );
}
