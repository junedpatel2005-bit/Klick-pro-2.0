"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Briefcase, CheckCircle2, MapPin, Plus, X } from "lucide-react";
import { AddressMapPicker } from "@/components/AddressMapPicker";
import { PhoneVerification } from "@/components/PhoneVerification";
import {
  SetupChapter,
  SetupReadinessCard,
  SetupSelect,
  SetupWorkspaceShell,
} from "@/components/setup/SetupWorkspaceShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CityAutocompleteInput } from "@/components/CityAutocompleteInput";
import { getAllStates, getDistrictsByState } from "@/lib/india-locations";
import type { MarketplaceCategory } from "@/lib/types/marketplace";
import { capitalizeFirst, capitalizeWords, cn } from "@/lib/utils";
import { invalidateCurrentUser } from "@/lib/current-user";
import { toast } from "sonner";

const serviceOptions = [
  ["RESIDENTIAL", "Residential"],
  ["COMMERCIAL", "Commercial"],
  ["INDUSTRIAL", "Industrial"],
  ["HEALTH_CARE", "Health Care"],
  ["PERSONAL_CARE", "Personal Care & Home Services"],
  ["EDUCATION", "Education"],
] as const;

function getRecommendedSkills(category: string) {
  const value = category.toLowerCase();
  if (value.includes("development") || value.includes("software") || value.includes("coding")) {
    return ["JavaScript", "TypeScript", "React", "Node.js", "API integration"];
  }
  if (value.includes("design")) {
    return ["Figma", "UI design", "UX research", "Prototyping", "Design systems"];
  }
  if (value.includes("marketing")) {
    return ["SEO", "Content strategy", "Social media", "Analytics", "Copywriting"];
  }
  if (value.includes("clean")) {
    return ["Deep cleaning", "Office cleaning", "Maintenance", "Sanitization"];
  }
  if (value.includes("plumb")) {
    return ["Pipe repair", "Drain cleaning", "Installation", "Maintenance"];
  }
  return ["Communication", "Project management", "Problem solving", "Quality assurance"];
}

type Profile = {
  professionalCategory: string | null;
  professionalCategoryId?: number | null;
  experienceYears: number | null;
  hourlyRate: number | null;
  serviceRadiusKm: number | null;
  professionalLatitude: number | null;
  professionalLongitude: number | null;
  professionalState: string | null;
  professionalDistrict: string | null;
  professionalCity?: string | null;
  address?: string | null;
  workMode: string;
  bio: string | null;
  professionalSkillsJson: string | null;
  phone: string | null;
};

type AccountSummary = {
  firstName?: string | null;
  lastName?: string | null;
  avatarUrl?: string | null;
  phoneVerifiedAt?: string | null;
};

export function ProfessionalProfileSetup() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [skillList, setSkillList] = useState<string[]>([]);
  const [skillDraft, setSkillDraft] = useState("");
  const [location, setLocation] = useState<[number, number]>([20.5937, 78.9629]);
  const [serviceRadiusKm, setServiceRadiusKm] = useState<string>("25");
  const [address, setAddress] = useState("");
  const [searchAddress, setSearchAddress] = useState("");
  const [state, setState] = useState("");
  const [district, setDistrict] = useState("");
  const [categories, setCategories] = useState<MarketplaceCategory[]>([]);
  const [segment, setSegment] = useState("RESIDENTIAL");
  const [workMode, setWorkMode] = useState("both");
  const [category, setCategory] = useState("");
  const [experienceDraft, setExperienceDraft] = useState("");
  const [hourlyRateDraft, setHourlyRateDraft] = useState("");
  const [bioDraft, setBioDraft] = useState("");
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [showSetupReminder, setShowSetupReminder] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [skippingSetup, setSkippingSetup] = useState(false);
  const isEdit = Boolean(profile?.professionalCategory);

  async function handleDontShowAgain() {
    setSkippingSetup(true);
    try {
      localStorage.setItem("klick_skip_setup", "1");
      document.cookie = "klick_skip_setup=1; path=/; max-age=31536000; SameSite=Lax";
      await fetch("/api/auth/skip-setup", { method: "POST" }).catch(() => null);
      toast.success("Setup skipped. You will not be redirected here on login");
      router.replace(isEdit ? "/professional-profile" : "/professional-home");
    } catch {
      router.replace(isEdit ? "/professional-profile" : "/professional-home");
    } finally {
      setSkippingSetup(false);
    }
  }

  const segmentRootCategory = categories.find(
    (item) => item.parentId === null && item.segment === segment,
  );
  const availableCategories = categories.filter((item) => {
    if (item.segment !== segment) return false;
    if (segmentRootCategory) {
      return item.parentId === segmentRootCategory.id;
    }
    return item.parentId === null;
  });

  async function fillAreaFromLocation(latitude: number, longitude: number) {
    try {
      const response = await fetch(`/api/geocode?lat=${latitude}&lon=${longitude}`);
      if (!response.ok) return;
      const data = (await response.json()) as {
        results?: Array<{ state?: string | null; district?: string | null }>;
      };
      const result = data.results?.[0];
      const matchedState = result?.state?.trim();
      const matchedDistrict = result?.district?.trim();
      if (!matchedState || !getAllStates().includes(matchedState)) return;
      setState(matchedState);
      const normalizedDistrict = matchedDistrict
        ?.replace(/\s+district$/i, "")
        .trim()
        .toLowerCase();
      const districtMatch = getDistrictsByState(matchedState).find(
        (item) => item.toLowerCase() === normalizedDistrict,
      );
      setDistrict(districtMatch ?? "");
    } catch {
      // The map location is still saved even when reverse geocoding is unavailable.
    }
  }

  useEffect(() => {
    void fetch("/api/v1/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { user?: AccountSummary | null } | null) => {
        if (!data?.user) return;
        setAccount(data.user);
        setAvatarUrl(data.user.avatarUrl ?? null);
        if (data.user.phoneVerifiedAt) setPhoneVerified(true);
      })
      .catch(() => setAvatarUrl(null));
  }, []);

  async function uploadAvatar(file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      const msg = "Only JPG, PNG, or WebP images are allowed.";
      setError(msg);
      toast.error(msg);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
      return;
    }
    setAvatarUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/profile/avatar", { method: "POST", body });
      const result = (await response.json()) as { avatarUrl?: string; error?: string };
      if (!response.ok || !result.avatarUrl)
        throw new Error(result.error ?? "Unable to upload photo.");
      setAvatarUrl(result.avatarUrl);
      window.dispatchEvent(new Event("servio:profile-updated"));
      toast.success("Profile photo updated");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to upload photo.");
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  }

  useEffect(() => {
    if (searchParams.get("profileSetup") !== "1") return;
    setShowSetupReminder(true);
    const timeout = window.setTimeout(() => setShowSetupReminder(false), 10_000);
    return () => window.clearTimeout(timeout);
  }, [searchParams]);

  useEffect(() => {
    void fetch("/api/v1/marketplace/categories")
      .then((response) => (response.ok ? response.json() : []))
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    void fetch("/api/v1/professional/profile")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { profile?: Profile | null } | null) => {
        if (!data?.profile) return;
        setProfile(data.profile);
        setCategory(data.profile.professionalCategory ?? "");
        setState(data.profile.professionalState ?? "");
        setDistrict(data.profile.professionalCity ?? data.profile.professionalDistrict ?? "");
        setAddress(data.profile.address ?? "");
        setExperienceDraft(data.profile.experienceYears?.toString() ?? "");
        setHourlyRateDraft(data.profile.hourlyRate?.toString() ?? "");
        setBioDraft(data.profile.bio ?? "");
        const savedWorkMode = data.profile.workMode?.toLowerCase();
        setWorkMode(
          savedWorkMode === "remote" || savedWorkMode === "on_site" ? savedWorkMode : "both",
        );
        if (
          data.profile.professionalLatitude !== null &&
          data.profile.professionalLongitude !== null
        ) {
          setLocation([data.profile.professionalLatitude, data.profile.professionalLongitude]);
        }
        if (data.profile.serviceRadiusKm !== null) {
          setServiceRadiusKm(data.profile.serviceRadiusKm.toString());
        }
        try {
          const savedSkills = JSON.parse(data.profile.professionalSkillsJson ?? "[]") as unknown;
          setSkillList(
            Array.isArray(savedSkills)
              ? savedSkills.filter((skill): skill is string => typeof skill === "string")
              : [],
          );
        } catch {
          setSkillList([]);
        }
      });
  }, []);

  useEffect(() => {
    if (!profile || !categories.length) return;
    const catId = profile.professionalCategoryId;
    const catName = profile.professionalCategory;
    if (!catId && !catName) return;
    const savedCategory =
      (catId ? categories.find((item) => item.id === catId) : null) ??
      (catName
        ? categories.find((item) => item.name.toLowerCase() === catName.toLowerCase())
        : null);

    if (savedCategory) {
      setSegment(savedCategory.segment);
      const parent = categories.find((item) => item.id === savedCategory.parentId);
      if (parent && parent.parentId !== null) {
        setCategory(parent.name);
      } else {
        setCategory(savedCategory.name);
      }
    }
  }, [categories, profile]);

  function addSkill(value: string) {
    const skill = value.trim().replace(/,$/, "");
    if (!skill || skillList.some((item) => item.toLowerCase() === skill.toLowerCase())) {
      setSkillDraft("");
      return;
    }
    setSkillList((current) => [...current, skill]);
    setSkillDraft("");
  }

  function removeSkill(skill: string) {
    setSkillList((current) => current.filter((item) => item !== skill));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!category) {
      setError("Choose a service category.");
      return;
    }
    if (!state) {
      setError("Please choose your state.");
      return;
    }
    if (!district.trim()) {
      setError("Please enter your city.");
      return;
    }
    setError(null);
    setPending(true);
    const chosenCategory = availableCategories.find((item) => item.name === category);
    const response = await fetch("/api/v1/professional/profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        segment,
        category,
        categoryId: chosenCategory?.id,
        state,
        district,
        city: district,
        address,
        experienceYears: experienceDraft ? Number(experienceDraft) : null,
        hourlyRate: hourlyRateDraft ? Number(hourlyRateDraft) : null,
        serviceRadiusKm:
          workMode === "remote" ? null : serviceRadiusKm ? Number(serviceRadiusKm) : null,
        latitude: location[0],
        longitude: location[1],
        workMode,
        bio: bioDraft,
        skills: skillList,
      }),
    });
    const result = (await response.json().catch(() => null)) as { error?: string } | null;
    setPending(false);
    if (!response.ok) {
      setError(result?.error ?? "Unable to save your professional profile.");
      return;
    }
    invalidateCurrentUser();
    window.dispatchEvent(new Event("servio:profile-updated"));
    toast.success(isEdit ? "Profile updated" : "Profile saved");
    router.push(isEdit ? "/professional-profile" : "/professional/dashboard");
  }

  const displayName = useMemo(() => {
    const full = `${account?.firstName ?? ""} ${account?.lastName ?? ""}`.trim();
    return full ? capitalizeWords(full) : "Your Name";
  }, [account]);

  const avatarInitials = useMemo(() => {
    const first = account?.firstName?.[0] ?? "";
    const last = account?.lastName?.[0] ?? "";
    return `${first}${last}`.toUpperCase() || "P";
  }, [account]);

  const locationSummary = useMemo(() => {
    const parts = [district.trim(), state.trim()].filter(Boolean);
    return parts.length ? capitalizeWords(parts.join(", ")) : "City, State";
  }, [district, state]);

  const parsedRate = Number(hourlyRateDraft);
  const serviceDone = Boolean(category);
  const locationDone = Boolean(state && district.trim());
  const expertiseDone = Boolean(skillList.length > 0 && bioDraft.trim());

  const sidebar = (
    <>
      <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">Live client preview</p>
          {workMode === "remote" ? (
            <span className="rounded-md border border-border/80 bg-muted/50 px-2 py-0.5 text-xs text-muted-foreground">
              Remote
            </span>
          ) : (
            <span className="rounded-md border border-border/80 bg-muted/50 px-2 py-0.5 font-mono text-xs tabular-nums text-muted-foreground">
              {serviceRadiusKm || 25} km
            </span>
          )}
        </div>

        <div className="mt-4 flex items-start gap-3">
          <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-border/70 bg-muted text-sm font-semibold text-primary">
            {avatarUrl ? (
              <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
            ) : (
              avatarInitials
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate font-display text-base font-semibold text-foreground">
                {displayName}
              </p>
              {phoneVerified ? (
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  strokeWidth={1.75}
                />
              ) : null}
            </div>
            <p className="truncate text-sm text-muted-foreground">
              {category ? capitalizeWords(category) : "Choose your category"}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border/60 pt-4 text-xs">
          <div>
            <p className="text-muted-foreground">Hourly rate</p>
            <p className="mt-0.5 font-semibold tabular-nums text-foreground">
              {Number.isFinite(parsedRate) && parsedRate > 0
                ? `₹${parsedRate.toLocaleString("en-IN")}/hr`
                : "Not set"}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Experience</p>
            <p className="mt-0.5 font-semibold tabular-nums text-foreground">
              {experienceDraft ? `${experienceDraft} yrs` : "Not set"}
            </p>
          </div>
        </div>

        <div className="mt-3 space-y-2 border-t border-border/60 pt-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{locationSummary}</span>
          </div>
          <div className="flex items-center gap-2">
            <Briefcase className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>
              {workMode === "remote"
                ? "Remote work"
                : workMode === "on_site"
                  ? "On-site visits"
                  : "Hybrid (on-site & remote)"}
            </span>
          </div>
        </div>

        {skillList.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/60 pt-3">
            {skillList.slice(0, 4).map((skill) => (
              <span
                key={skill}
                className="rounded-md border border-border/80 bg-muted/40 px-2 py-0.5 text-xs text-foreground"
              >
                {capitalizeWords(skill)}
              </span>
            ))}
            {skillList.length > 4 ? (
              <span className="px-1 py-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                +{skillList.length - 4}
              </span>
            ) : null}
          </div>
        ) : null}

        {bioDraft.trim() ? (
          <p className="mt-3 line-clamp-2 border-t border-border/60 pt-3 text-xs leading-5 text-muted-foreground">
            {capitalizeFirst(bioDraft.trim())}
          </p>
        ) : null}
      </div>

      <SetupReadinessCard
        items={[
          { label: "Phone number verified", done: phoneVerified },
          { label: "Category and rate set", done: serviceDone },
          { label: "Service area pinned", done: locationDone },
          { label: "Skills and bio added", done: expertiseDone },
        ]}
        footerNote="Clients see this summary when browsing verified professionals and inviting bids."
      />
    </>
  );

  return (
    <SetupWorkspaceShell
      contextLabel="Professional profile"
      title={isEdit ? "Update your professional profile" : "Set up your professional profile"}
      subtitle={
        isEdit
          ? "Keep your service category, coverage area, and skills accurate for incoming jobs."
          : "Add the core details clients review before inviting or hiring you."
      }
      backHref={isEdit ? "/professional-profile" : "/professional/dashboard"}
      preferBackHref={!isEdit}
      skippingSetup={skippingSetup}
      onSkipSetup={handleDontShowAgain}
      showSetupReminder={showSetupReminder}
      avatarUrl={avatarUrl}
      avatarInitials={avatarInitials}
      avatarUploading={avatarUploading}
      avatarInputRef={avatarInputRef}
      onAvatarSelect={(file) => void uploadAvatar(file)}
      sidebar={sidebar}
    >
      <form
        onSubmit={submit}
        className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs"
      >
        <SetupChapter
          step="01"
          title="Contact verification"
          description="Verify a mobile number so clients and payout alerts can reach you"
          completed={phoneVerified}
        >
          <PhoneVerification
            role="PROFESSIONAL"
            initialPhone={profile?.phone}
            onVerified={() => setPhoneVerified(true)}
          />
        </SetupChapter>

        <SetupChapter
          step="02"
          title="Service category and pricing"
          description="Choose your primary specialty and baseline rate"
          completed={serviceDone}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="service-segment">Service type</Label>
              <SetupSelect
                id="service-segment"
                value={segment}
                onChange={(event) => {
                  setSegment(event.target.value);
                  setCategory("");
                }}
              >
                {serviceOptions.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SetupSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="category">Category</Label>
              <SetupSelect
                id="category"
                name="category"
                required
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">Select Category</option>
                {category && !availableCategories.some((item) => item.name === category) && (
                  <option value={category}>{category} (please reselect)</option>
                )}
                {availableCategories.map((item) => (
                  <option key={item.id} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </SetupSelect>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="experienceYears">Years of experience</Label>
              <Input
                id="experienceYears"
                name="experienceYears"
                type="number"
                min="0"
                max="70"
                value={experienceDraft}
                onChange={(e) => setExperienceDraft(e.target.value)}
                placeholder="e.g. 5"
                className="h-10 tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hourlyRate">Hourly rate (₹)</Label>
              <Input
                id="hourlyRate"
                name="hourlyRate"
                type="number"
                min="0"
                value={hourlyRateDraft}
                onChange={(e) => setHourlyRateDraft(e.target.value)}
                placeholder="e.g. 800"
                className="h-10 tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="workMode">Work mode</Label>
              <SetupSelect
                id="workMode"
                name="workMode"
                value={workMode}
                onChange={(event) => setWorkMode(event.target.value)}
              >
                <option value="both">Hybrid (both)</option>
                <option value="remote">Remote only</option>
                <option value="on_site">On-site only</option>
              </SetupSelect>
            </div>
          </div>
        </SetupChapter>

        <SetupChapter
          step="03"
          title="Location and travel radius"
          description="Pin your base area on the map so nearby clients can discover you"
          completed={locationDone}
        >
          <div className="rounded-xl border border-border/70 bg-background p-4">
            <AddressMapPicker
              id="professional-location"
              value={searchAddress}
              coordinates={
                location[0] !== null && location[1] !== null ? [location[0], location[1]] : null
              }
              onChange={(value) => setSearchAddress(value)}
              onCoordinatesChange={(lat, lng) => {
                setLocation([lat, lng]);
                void fillAreaFromLocation(lat, lng);
              }}
              onLocationChange={(newState, newCity) => {
                if (newState) setState(newState);
                if (newCity) setDistrict(newCity);
              }}
              radiusKm={workMode !== "remote" ? Number(serviceRadiusKm) || 25 : null}
            />
          </div>

          {workMode !== "remote" && (
            <div className="space-y-3 rounded-xl border border-border/70 bg-background p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="serviceRadiusKm" className="text-sm font-medium text-foreground">
                    Service coverage radius
                  </Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Updates the travel ring shown on your map
                  </p>
                </div>
                <span className="rounded-md border border-border bg-muted/50 px-2.5 py-1 font-mono text-sm font-semibold tabular-nums text-foreground">
                  {serviceRadiusKm || 25} km
                </span>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min="1"
                  max="100"
                  step="1"
                  value={serviceRadiusKm || "25"}
                  onChange={(e) => setServiceRadiusKm(e.target.value)}
                  className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-muted accent-primary"
                />
                <div className="relative w-24 shrink-0">
                  <Input
                    id="serviceRadiusKm"
                    type="number"
                    min="1"
                    max="500"
                    value={serviceRadiusKm}
                    onChange={(e) => setServiceRadiusKm(e.target.value)}
                    placeholder="25"
                    className="h-9 pr-8 text-right font-mono text-sm tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                    km
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-muted-foreground">Presets:</span>
                {[5, 10, 25, 50, 100].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setServiceRadiusKm(String(preset))}
                    className={cn(
                      "rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums transition-colors",
                      Number(serviceRadiusKm) === preset
                        ? "border-primary bg-primary text-primary-foreground font-medium"
                        : "border-border/80 bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {preset} km
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="professional-state">State</Label>
              <SetupSelect
                id="professional-state"
                value={state}
                onChange={(event) => {
                  setState(event.target.value);
                  setDistrict("");
                }}
                required
              >
                <option value="">Select state</option>
                {getAllStates().map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </SetupSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="professional-city">City</Label>
              <CityAutocompleteInput
                id="professional-city"
                value={district}
                stateFilter={state}
                onStateDetect={setState}
                onChange={setDistrict}
                placeholder="City or district"
                required
                className="h-10"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="manual-address">Full street address</Label>
            <Input
              id="manual-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House or shop no., street, locality, city, state and PIN code"
              className="h-10"
            />
          </div>
        </SetupChapter>

        <SetupChapter
          step="04"
          title="Skills and overview"
          description="Highlight relevant capabilities and write a clear introduction for clients"
          completed={expertiseDone}
        >
          <div className="space-y-2">
            <Label htmlFor="skill-entry">Skills</Label>
            <div className="flex min-h-11 flex-wrap items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
              {skillList.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-foreground"
                >
                  {capitalizeWords(skill)}
                  <button
                    type="button"
                    onClick={() => removeSkill(skill)}
                    className="rounded-sm text-muted-foreground transition-colors hover:text-destructive"
                    aria-label={`Remove ${skill}`}
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </span>
              ))}
              <input
                id="skill-entry"
                value={skillDraft}
                onChange={(event) => setSkillDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === ",") {
                    event.preventDefault();
                    addSkill(skillDraft);
                  }
                }}
                placeholder={
                  skillList.length ? "Add another skill" : "Add a skill and press Enter"
                }
                className="h-7 min-w-[180px] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
              <button
                type="button"
                onClick={() => addSkill(skillDraft)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Add skill"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-muted-foreground">Suggested:</span>
              {getRecommendedSkills(category)
                .filter(
                  (skill) => !skillList.some((item) => item.toLowerCase() === skill.toLowerCase()),
                )
                .map((skill) => (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => addSkill(skill)}
                    className="rounded-md border border-dashed border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                  >
                    + {skill}
                  </button>
                ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bio">About your services</Label>
            <Textarea
              id="bio"
              name="bio"
              value={bioDraft}
              onChange={(e) => setBioDraft(e.target.value)}
              rows={4}
              placeholder="Summarize your experience, tools or materials you bring, and types of projects you handle"
              className="resize-none"
            />
          </div>
        </SetupChapter>

        <div className="border-t border-border/70 bg-muted/20 p-6 sm:px-8">
          {error ? (
            <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              You can update your rate, coverage radius, and skills anytime
            </p>
            <Button type="submit" className="h-10 px-6 font-medium" disabled={pending}>
              {pending ? "Saving..." : isEdit ? "Save changes" : "Save and open dashboard"}
            </Button>
          </div>
        </div>
      </form>
    </SetupWorkspaceShell>
  );
}
