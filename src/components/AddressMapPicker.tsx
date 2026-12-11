"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { matchIndiaLocation } from "@/lib/india-locations";

const GoogleMapView = dynamic(() => import("@/components/GoogleAddressMap"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-lg bg-muted" />,
});

type GeocodeResult = {
  address: string;
  lat: number;
  lon: number;
  state?: string | null;
  city?: string | null;
  district?: string | null;
};

type SearchOption = {
  key: string;
  placeId?: string;
  address: string;
  mainText: string;
  secondaryText?: string;
  lat?: number;
  lon?: number;
  state?: string | null;
  city?: string | null;
  district?: string | null;
};

type GeocodeResponse = {
  results?: GeocodeResult[];
  suggestions?: Array<{
    placeId: string;
    address: string;
    mainText?: string;
    secondaryText?: string;
  }>;
  error?: string;
};

function mapResponseToOptions(data: GeocodeResponse): SearchOption[] {
  if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
    return data.suggestions
      .filter((item) => Boolean(item.placeId && item.address))
      .map((item) => ({
        key: item.placeId,
        placeId: item.placeId,
        address: item.address,
        mainText: item.mainText || item.address,
        secondaryText: item.secondaryText || "",
      }));
  }

  return (data.results ?? [])
    .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lon))
    .map((item) => ({
      key: `${item.lat}-${item.lon}-${item.address}`,
      address: item.address,
      mainText: item.address,
      lat: item.lat,
      lon: item.lon,
      state: item.state,
      city: item.city,
      district: item.district,
    }));
}

export function AddressMapPicker({
  id,
  value,
  onChange,
  onCoordinatesChange,
  coordinates,
  onLocationChange,
  onCurrentLocation,
  radiusKm,
  mapFirst = true,
  showManualAddress = false,
  manualAddress,
  onManualAddressChange,
  suppressSearchValue,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onCoordinatesChange?: (latitude: number, longitude: number) => void;
  coordinates?: [number, number] | null;
  onLocationChange?: (state: string, district: string) => void;
  onCurrentLocation?: () => void;
  radiusKm?: number | null;
  mapFirst?: boolean;
  showManualAddress?: boolean;
  manualAddress?: string;
  onManualAddressChange?: (value: string) => void;
  suppressSearchValue?: string;
}) {
  const [results, setResults] = useState<SearchOption[]>([]);
  const [point, setPoint] = useState<[number, number]>(
    coordinates && Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1])
      ? coordinates
      : [20.5937, 78.9629],
  );
  const [hasCoordinates, setHasCoordinates] = useState<boolean>(
    Boolean(coordinates && Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1])),
  );
  const [searchStatus, setSearchStatus] = useState("");
  const [pinStatus, setPinStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  // Track the address that was selected by user or resolved from pin to prevent unwanted dropdowns
  const lastSelectedAddressRef = useRef<string>(value);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const hasCenteredFromInitialValueRef = useRef(false);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (coordinates && Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1])) {
      setPoint(coordinates);
      setHasCoordinates(true);
    }
  }, [coordinates]);

  // When an existing address is pre-filled without coordinates (e.g. Client Profile edit),
  // silently center the map pin on it once without opening the suggestion dropdown.
  useEffect(() => {
    if (
      hasCenteredFromInitialValueRef.current ||
      coordinates ||
      value.trim().length < 5 ||
      value === suppressSearchValue
    ) {
      return;
    }
    hasCenteredFromInitialValueRef.current = true;
    const controller = new AbortController();
    void fetch(`/api/geocode?q=${encodeURIComponent(value.trim())}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((d: { results?: GeocodeResult[] } | null) => {
        const first = d?.results?.[0];
        if (first && Number.isFinite(first.lat) && Number.isFinite(first.lon)) {
          setPoint([first.lat, first.lon]);
          setHasCoordinates(true);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [coordinates, value, suppressSearchValue]);

  useEffect(() => {
    // If the value matches the address that was just selected, resolved from pin, or picked from saved locations, do NOT search or show dropdown
    if (value && (value === lastSelectedAddressRef.current || value === suppressSearchValue)) {
      lastSelectedAddressRef.current = value;
      setResults([]);
      setShowDropdown(false);
      setSearching(false);
      return;
    }

    if (value.trim().length < 3) {
      setResults([]);
      setShowDropdown(false);
      setSearching(false);
      setSearched(false);
      setSearchStatus("");
      return;
    }

    setSearching(true);
    const t = setTimeout(async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const r = await fetch(`/api/geocode?q=${encodeURIComponent(value)}&autocomplete=1`, {
          signal: controller.signal,
        });
        const d = (await r.json()) as GeocodeResponse;
        const valid = mapResponseToOptions(d);
        setResults(valid);
        setShowDropdown(valid.length > 0);
        setSearchStatus(d.error ?? "");
      } catch (error) {
        setResults([]);
        setShowDropdown(false);
        setSearchStatus(
          error instanceof Error && error.name === "AbortError"
            ? "Address search timed out. You can still enter an address manually."
            : "Address search is unavailable. You can still enter an address manually.",
        );
      } finally {
        clearTimeout(timeout);
        setSearching(false);
        setSearched(true);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [value, suppressSearchValue]);

  const applyResolvedLocation = useCallback(
    (item: GeocodeResult) => {
      lastSelectedAddressRef.current = item.address;
      onChange(item.address);
      if (onManualAddressChange) onManualAddressChange(item.address);
      setPoint([item.lat, item.lon]);
      setHasCoordinates(true);
      onCoordinatesChange?.(item.lat, item.lon);
      const matched = matchIndiaLocation(item.state, item.district);
      onLocationChange?.(matched.state, item.city || item.district || matched.district);
      setResults([]);
      setShowDropdown(false);
      setSearched(false);
      setSearchStatus("");
      setPinStatus("");
    },
    [onChange, onManualAddressChange, onCoordinatesChange, onLocationChange],
  );

  const handleSelectLocation = useCallback(
    async (item: SearchOption) => {
      if (item.lat !== undefined && item.lon !== undefined) {
        applyResolvedLocation({
          address: item.address,
          lat: item.lat,
          lon: item.lon,
          state: item.state,
          city: item.city,
          district: item.district,
        });
        return;
      }

      if (!item.placeId) return;
      lastSelectedAddressRef.current = item.address;
      onChange(item.address);
      setShowDropdown(false);
      setPinStatus("Locating selected area…");
      try {
        const res = await fetch(`/api/geocode?placeId=${encodeURIComponent(item.placeId)}`);
        const data = (await res.json()) as GeocodeResponse;
        const resolved = data.results?.[0];
        if (resolved && Number.isFinite(resolved.lat) && Number.isFinite(resolved.lon)) {
          applyResolvedLocation({
            ...resolved,
            address: resolved.address || item.address,
          });
        } else {
          setPinStatus(data.error ?? "Could not pinpoint that location. Try dragging the pin.");
        }
      } catch {
        setPinStatus("Could not pinpoint that location. Try dragging the pin.");
      }
    },
    [applyResolvedLocation, onChange],
  );

  const handleInputFocusOrClick = useCallback(async () => {
    if (value && (value === lastSelectedAddressRef.current || value === suppressSearchValue)) {
      return;
    }
    if (results.length > 0) {
      setShowDropdown(true);
      return;
    }
    if (value.trim().length >= 3) {
      try {
        const r = await fetch(`/api/geocode?q=${encodeURIComponent(value)}&autocomplete=1`);
        const d = (await r.json()) as GeocodeResponse;
        const valid = mapResponseToOptions(d);
        if (valid.length > 0) {
          setResults(valid);
          setShowDropdown(true);
        }
      } catch {
        // Ignored
      }
    }
  }, [results.length, value, suppressSearchValue]);

  async function resolve(lat: number, lon: number) {
    setPoint([lat, lon]);
    setHasCoordinates(true);
    onCoordinatesChange?.(lat, lon);
    setPinStatus("Finding address…");
    try {
      const r = await fetch(`/api/geocode?lat=${lat}&lon=${lon}`);
      const d = (await r.json()) as { results?: GeocodeResult[]; error?: string };
      if (d.results?.[0]) {
        applyResolvedLocation(d.results[0]);
      } else {
        setPinStatus(d.error ?? "Address not found for that point.");
      }
    } catch {
      setPinStatus("Could not look up that location. You can still enter an address manually.");
    }
  }

  const searchSection = (
    <div ref={searchContainerRef} className="space-y-1.5">
      <div className="space-y-1.5">
        <Label htmlFor={id} className={mapFirst ? "text-xs font-semibold" : undefined}>
          {mapFirst ? "Search location or area" : "Search or enter address"}
        </Label>
        <Input
          id={id}
          value={value}
          onChange={(e) => {
            if (
              lastSelectedAddressRef.current &&
              e.target.value !== lastSelectedAddressRef.current
            ) {
              lastSelectedAddressRef.current = "";
            }
            onChange(e.target.value);
          }}
          onClick={() => void handleInputFocusOrClick()}
          onFocus={() => void handleInputFocusOrClick()}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !results[0]) return;
            e.preventDefault();
            void handleSelectLocation(results[0]);
          }}
          placeholder={
            mapFirst
              ? "Type area, landmark, or street to locate on map..."
              : "Enter complete address: house no., street, area, city, state and PIN code"
          }
          maxLength={300}
        />
      </div>
      {searching && (
        <p className={mapFirst ? "text-xs text-muted-foreground" : "text-sm text-muted-foreground"}>
          Searching…
        </p>
      )}
      {!searching && showDropdown && results.length > 0 && (
        <ul
          className={`${mapFirst ? "max-h-56" : "max-h-72"} overflow-y-auto rounded-lg border bg-card shadow-md animate-in fade-in-50 duration-150`}
        >
          {results.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                className={`flex w-full items-start gap-2 px-3 ${mapFirst ? "py-2 text-xs" : "py-2.5 text-sm"} text-left transition-colors hover:bg-muted cursor-pointer`}
                onClick={() => void handleSelectLocation(item)}
              >
                <MapPin
                  className={`mt-0.5 ${mapFirst ? "size-3.5" : "size-4"} shrink-0 text-primary`}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{item.mainText}</span>
                  {item.secondaryText ? (
                    <span className="block truncate text-muted-foreground">
                      {item.secondaryText}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!searching && searched && results.length === 0 && (
        <p className={mapFirst ? "text-xs text-muted-foreground" : "text-sm text-muted-foreground"}>
          {searchStatus ||
            (mapFirst
              ? "No matches found. Drag the pin on the map or enter address manually."
              : "No matches found. You can drop a pin on the map or enter the address manually.")}
        </p>
      )}
    </div>
  );

  if (mapFirst) {
    return (
      <div className="flex flex-col gap-3">
        {/* 1. Map comes FIRST */}
        <div className="overflow-hidden rounded-xl border border-border">
          <GoogleMapView
            point={point}
            onPointChange={resolve}
            radiusKm={radiusKm}
            hasCoordinates={hasCoordinates}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            Click or drag the pin on the map to set your exact location.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onCurrentLocation?.();
              navigator.geolocation?.getCurrentPosition(
                (p) => void resolve(p.coords.latitude, p.coords.longitude),
                () => setPinStatus("Location permission was not granted."),
              );
            }}
            className="gap-1.5 h-8 text-xs cursor-pointer"
          >
            <MapPin className="h-3.5 w-3.5 text-primary" />
            Use my current location
          </Button>
        </div>
        {pinStatus && <p className="text-xs text-amber-600 dark:text-amber-400">{pinStatus}</p>}

        {/* 2. Search address */}
        {searchSection}

        {/* 3. Manual address input */}
        {showManualAddress && (
          <div className="space-y-1.5 pt-1">
            <Label htmlFor={`${id}-manual`} className="text-xs font-semibold">
              Complete address (Manual entry / edit)
            </Label>
            <Input
              id={`${id}-manual`}
              value={manualAddress !== undefined ? manualAddress : value}
              onChange={(e) => {
                if (onManualAddressChange) {
                  onManualAddressChange(e.target.value);
                } else {
                  onChange(e.target.value);
                }
              }}
              placeholder="Flat / House no., building, street, area, PIN code"
              maxLength={300}
            />
            <p className="text-[11px] text-muted-foreground">
              Add your flat/house number, building, floor, or landmark manually.
            </p>
          </div>
        )}

        <p className="text-[11px] text-muted-foreground">Map data © Google</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="order-2">
        <GoogleMapView
          point={point}
          onPointChange={resolve}
          radiusKm={radiusKm}
          hasCoordinates={hasCoordinates}
        />
      </div>
      <p className="order-2 text-sm text-muted-foreground">
        Click or drag the pin on the map to set the exact job location.
      </p>
      <div className="order-2 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            onCurrentLocation?.();
            navigator.geolocation?.getCurrentPosition(
              (p) => void resolve(p.coords.latitude, p.coords.longitude),
              () => setPinStatus("Location permission was not granted."),
            );
          }}
          className="cursor-pointer"
        >
          Use my current location
        </Button>
        {pinStatus && <span className="text-sm text-muted-foreground">{pinStatus}</span>}
      </div>
      {searchSection}
      <p className="order-3 text-xs text-muted-foreground">Map data © Google</p>
    </div>
  );
}
