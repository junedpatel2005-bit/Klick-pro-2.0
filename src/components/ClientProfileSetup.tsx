"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Mail, MapPin, Phone } from "lucide-react";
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
import { CityAutocompleteInput } from "@/components/CityAutocompleteInput";
import { getAllStates, getDistrictsByState } from "@/lib/india-locations";
import { capitalizeWords } from "@/lib/utils";
import { invalidateCurrentUser } from "@/lib/current-user";
import { toast } from "sonner";

type AccountData = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  phoneVerifiedAt: string | null;
  avatarUrl: string | null;
  address: string | null;
};

type ProfileData = {
  address: string;
  profilePhotoUrl: string | null;
} | null;

export function ClientProfileSetup() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [account, setAccount] = useState<AccountData | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [address, setAddress] = useState("");
  const [searchAddress, setSearchAddress] = useState("");
  const [state, setState] = useState("");
  const [district, setDistrict] = useState("");
  const [location, setLocation] = useState<[number, number]>([20.5937, 78.9629]);
  const [locationPinned, setLocationPinned] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSetupReminder, setShowSetupReminder] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [skippingSetup, setSkippingSetup] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  async function handleDontShowAgain() {
    setSkippingSetup(true);
    try {
      localStorage.setItem("klick_skip_setup", "1");
      document.cookie = "klick_skip_setup=1; path=/; max-age=31536000; SameSite=Lax";
      await fetch("/api/auth/skip-setup", { method: "POST" }).catch(() => null);
      toast.success("Setup skipped. You will not be redirected here on login");
      router.replace("/dashboard");
    } catch {
      router.replace("/dashboard");
    } finally {
      setSkippingSetup(false);
    }
  }

  useEffect(() => {
    if (searchParams.get("profileSetup") !== "1") return;
    setShowSetupReminder(true);
    const timeout = window.setTimeout(() => setShowSetupReminder(false), 10_000);
    return () => window.clearTimeout(timeout);
  }, [searchParams]);

  useEffect(() => {
    async function loadData() {
      try {
        const response = await fetch("/api/v1/profile");
        if (!response.ok) return;
        const result = (await response.json()) as {
          account: AccountData;
          profile: ProfileData;
        };
        const acc = result.account;
        const prof = result.profile;
        setAccount(acc);
        setFirstName(acc.firstName || "");
        setLastName(acc.lastName || "");
        const currentAddr = prof?.address || acc.address || "";
        setAddress(currentAddr);
        setAvatarUrl(prof?.profilePhotoUrl || acc.avatarUrl || null);
        setPhoneVerified(Boolean(acc.phoneVerifiedAt));
        setIsEdit(Boolean(prof?.address || acc.address));
      } catch {
        // Silently proceed with blank fields
      }
    }
    void loadData();
  }, []);

  const initials = useMemo(() => {
    const first = firstName[0] ?? account?.firstName[0] ?? "";
    const last = lastName[0] ?? account?.lastName[0] ?? "";
    return `${first}${last}`.toUpperCase() || "C";
  }, [firstName, lastName, account]);

  const displayName = useMemo(() => {
    const combined = `${firstName} ${lastName}`.trim();
    return combined ? capitalizeWords(combined) : "Your Name";
  }, [firstName, lastName]);

  const resolvedAddress = useMemo(
    () => address.trim() || [district, state].filter(Boolean).join(", "),
    [address, district, state],
  );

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
      if (!response.ok || !result.avatarUrl) {
        throw new Error(result.error ?? "Unable to upload photo.");
      }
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!firstName.trim()) {
      setError("Please enter your first name.");
      return;
    }
    if (!lastName.trim()) {
      setError("Please enter your last name.");
      return;
    }
    const finalAddress = resolvedAddress;
    if (!finalAddress) {
      setError("Please select your address on the map or enter it manually.");
      return;
    }

    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/v1/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          address: finalAddress,
          profilePhotoUrl: avatarUrl,
          phone: account?.phone || undefined,
        }),
      });

      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      setPending(false);
      if (!response.ok) {
        setError(result?.error ?? "Unable to save your client profile.");
        return;
      }
      invalidateCurrentUser();
      window.dispatchEvent(new Event("servio:profile-updated"));
      toast.success(isEdit ? "Profile updated" : "Profile saved");
      router.push("/dashboard");
    } catch (err) {
      setPending(false);
      setError(err instanceof Error ? err.message : "Unable to save your profile.");
    }
  }

  const identityDone = Boolean(firstName.trim() && lastName.trim());
  const locationDone = Boolean(resolvedAddress || locationPinned);

  const sidebar = (
    <>
      <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-xs">
        <p className="text-xs font-medium text-muted-foreground">Live client card</p>
        <div className="mt-4 flex items-center gap-3">
          <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-border/70 bg-muted text-sm font-semibold text-primary">
            {avatarUrl ? (
              <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
            ) : (
              initials
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-semibold text-foreground">
              {displayName}
            </p>
            <p className="truncate text-xs text-muted-foreground">Client account</p>
          </div>
        </div>

        <div className="mt-4 space-y-2.5 border-t border-border/60 pt-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <Mail className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{account?.email || "Email verified"}</span>
          </div>
          <div className="flex items-center gap-2">
            <Phone className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate tabular-nums">
              {phoneVerified
                ? account?.phone || "Phone verified"
                : account?.phone || "Phone pending verification"}
            </span>
            {phoneVerified ? (
              <CheckCircle2
                className="ml-auto h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                strokeWidth={1.75}
              />
            ) : null}
          </div>
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span className="line-clamp-2">
              {resolvedAddress
                ? capitalizeWords(resolvedAddress)
                : "Pin or enter your primary address"}
            </span>
          </div>
        </div>
      </div>

      <SetupReadinessCard
        items={[
          { label: "Profile photo added", done: Boolean(avatarUrl) },
          { label: "Full name entered", done: identityDone },
          { label: "Phone number verified", done: phoneVerified },
          { label: "Primary location set", done: locationDone },
        ]}
        footerNote="Your address helps match local professionals for on-site jobs and is shared only after you hire."
      />
    </>
  );

  return (
    <SetupWorkspaceShell
      contextLabel="Client profile"
      title={isEdit ? "Update your client profile" : "Complete your client profile"}
      subtitle={
        isEdit
          ? "Keep your contact details and default address up to date for faster job postings."
          : "Add your name, verify your phone, and set a primary address so local professionals can reach you."
      }
      backHref="/dashboard"
      preferBackHref={!isEdit}
      skippingSetup={skippingSetup}
      onSkipSetup={handleDontShowAgain}
      showSetupReminder={showSetupReminder}
      avatarUrl={avatarUrl}
      avatarInitials={initials}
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
          title="Identity and contact"
          description="Your name appears on job posts, proposals, and invoices"
          completed={identityDone && phoneVerified}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="firstName">First name</Label>
              <Input
                id="firstName"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                placeholder="First name"
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lastName">Last name</Label>
              <Input
                id="lastName"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
                placeholder="Last name"
                className="h-10"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email">Email address</Label>
            <div className="relative">
              <Input
                id="email"
                value={account?.email ?? ""}
                readOnly
                disabled
                className="h-10 bg-muted/40 pr-24"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Verified
              </span>
            </div>
          </div>

          <PhoneVerification
            role="CLIENT"
            initialPhone={account?.phone}
            onVerified={() => setPhoneVerified(true)}
          />
        </SetupChapter>

        <SetupChapter
          step="02"
          title="Primary service address"
          description="Search on the map or enter your street address manually"
          completed={locationDone}
        >
          <div className="rounded-xl border border-border/70 bg-background p-4">
            <AddressMapPicker
              id="client-location"
              value={searchAddress}
              coordinates={
                location[0] !== null && location[1] !== null ? [location[0], location[1]] : null
              }
              onChange={(value) => setSearchAddress(value)}
              onCoordinatesChange={(lat, lng) => {
                setLocation([lat, lng]);
                setLocationPinned(true);
                void fillAreaFromLocation(lat, lng);
              }}
              onLocationChange={(newState, newCity) => {
                if (newState) setState(newState);
                if (newCity) setDistrict(newCity);
              }}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="state">State</Label>
              <SetupSelect
                id="state"
                value={state}
                onChange={(event) => {
                  setState(event.target.value);
                  setDistrict("");
                }}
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
              <Label htmlFor="district">City / District</Label>
              <CityAutocompleteInput
                id="district"
                value={district}
                stateFilter={state}
                onStateDetect={setState}
                onChange={setDistrict}
                placeholder="City or district"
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
              placeholder="House or flat no., street, locality, city, state and PIN code"
              className="h-10"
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
              You can edit your address or add more saved locations anytime
            </p>
            <Button type="submit" className="h-10 px-6 font-medium" disabled={pending}>
              {pending ? "Saving..." : isEdit ? "Save changes" : "Save and continue"}
            </Button>
          </div>
        </div>
      </form>
    </SetupWorkspaceShell>
  );
}
