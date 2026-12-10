"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, MapPin, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { getAllCitiesAndDistricts, getCitiesByState, getStateByCity } from "@/lib/india-locations";
import { cn } from "@/lib/utils";

const POPULAR_CITIES = [
  "Mumbai",
  "Delhi",
  "Bengaluru",
  "Hyderabad",
  "Ahmedabad",
  "Chennai",
  "Kolkata",
  "Surat",
  "Pune",
  "Jaipur",
  "Lucknow",
  "Vadodara",
  "Rajkot",
  "Vapi",
  "Palej",
];

/**
 * Searchable city combobox with state-scoped all-city listing and live match filtering.
 * - When `stateFilter` is selected and the user clicks/focuses the input, all cities of that state are shown.
 * - When the user types, matching cities (prefix first, then substring matches) are shown.
 */
export function CityAutocompleteInput({
  id,
  value,
  onChange,
  stateFilter,
  onStateDetect,
  extraCities = [],
  placeholder,
  className = "rounded-xl text-sm",
  required = false,
}: {
  id?: string;
  value: string;
  onChange: (city: string) => void;
  stateFilter?: string;
  onStateDetect?: (state: string) => void;
  extraCities?: string[];
  placeholder?: string;
  className?: string;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const normalizedState = stateFilter?.trim() ?? "";

  const candidates = useMemo(() => {
    const base = normalizedState ? getCitiesByState(normalizedState) : getAllCitiesAndDistricts();
    if (!extraCities.length) return base;
    const byLower = new Map<string, string>();
    for (const item of base) {
      const cleaned = item.trim();
      if (cleaned) byLower.set(cleaned.toLowerCase(), cleaned);
    }
    for (const item of extraCities) {
      const cleaned = item.trim();
      if (cleaned && !byLower.has(cleaned.toLowerCase())) {
        byLower.set(cleaned.toLowerCase(), cleaned);
      }
    }
    return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b));
  }, [normalizedState, extraCities]);

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) {
      if (normalizedState) return candidates;
      const popularSet = new Set(POPULAR_CITIES.map((c) => c.toLowerCase()));
      const popular = POPULAR_CITIES.filter((c) =>
        candidates.some((cand) => cand.toLowerCase() === c.toLowerCase()),
      );
      const rest = candidates.filter((c) => !popularSet.has(c.toLowerCase())).slice(0, 60);
      return [...popular, ...rest];
    }

    const filtered = candidates
      .filter((name) => name.toLowerCase().includes(q))
      .sort((a, b) => {
        const al = a.toLowerCase();
        const bl = b.toLowerCase();
        const aExact = al === q ? 0 : 1;
        const bExact = bl === q ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        const aStarts = al.startsWith(q) ? 0 : 1;
        const bStarts = bl.startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.localeCompare(b);
      });

    return normalizedState ? filtered : filtered.slice(0, 50);
  }, [value, candidates, normalizedState]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [value, normalizedState, open]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const resolvedPlaceholder =
    placeholder ??
    (normalizedState
      ? `Select city in ${normalizedState}`
      : "e.g., Mumbai, Surat, Ahmedabad, Bengaluru");

  const hasValue = value.trim().length > 0;
  const showList = open && (matches.length > 0 || hasValue || Boolean(normalizedState));

  function detectAndNotifyState(cityName: string) {
    if (!onStateDetect) return;
    const detected = getStateByCity(cityName, normalizedState);
    if (detected && detected !== normalizedState) {
      onStateDetect(detected);
    }
  }

  function selectCity(cityName: string) {
    onChange(cityName);
    detectAndNotifyState(cityName);
    setOpen(false);
    setActiveIndex(-1);
  }

  return (
    <div ref={containerRef} className="relative">
      <Input
        ref={inputRef}
        id={id}
        required={required}
        className={cn(className, hasValue ? "pr-14" : "pr-8")}
        value={value}
        onFocus={() => {
          if (normalizedState || hasValue) {
            setOpen(true);
          }
        }}
        onClick={() => {
          if (normalizedState || hasValue) {
            setOpen(true);
          }
        }}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next);
          detectAndNotifyState(next);
          setOpen(Boolean(normalizedState || next.trim().length > 0));
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            if (!showList && (normalizedState || hasValue || candidates.length > 0)) {
              event.preventDefault();
              setOpen(true);
              setActiveIndex(0);
              return;
            }
            if (matches.length > 0) {
              event.preventDefault();
              setActiveIndex((prev) => (prev + 1) % matches.length);
            }
          } else if (event.key === "ArrowUp") {
            if (showList && matches.length > 0) {
              event.preventDefault();
              setActiveIndex((prev) => (prev <= 0 ? matches.length - 1 : prev - 1));
            }
          } else if (event.key === "Escape") {
            setOpen(false);
          } else if (event.key === "Enter" && showList) {
            const target =
              activeIndex >= 0
                ? matches[activeIndex]
                : value.trim().length > 0 && matches.length === 1
                  ? matches[0]
                  : undefined;
            if (target) {
              event.preventDefault();
              selectCity(target);
            }
          }
        }}
        placeholder={resolvedPlaceholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-autocomplete="list"
      />

      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
        {hasValue && (
          <button
            type="button"
            aria-label="Clear city"
            onMouseDown={(event) => {
              event.preventDefault();
              onChange("");
              setOpen(Boolean(normalizedState));
              inputRef.current?.focus();
            }}
            className="grid h-5 w-5 place-items-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          aria-label={showList ? "Hide cities" : "Show cities"}
          onMouseDown={(event) => {
            event.preventDefault();
            setOpen((prev) => !prev);
            inputRef.current?.focus();
          }}
          className="grid h-5 w-5 place-items-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ChevronDown
            className={cn("h-3.5 w-3.5 transition-transform", showList && "rotate-180")}
          />
        </button>
      </div>

      {showList && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
          <div className="flex items-center justify-between border-b border-border/60 bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
            <span className="truncate">
              {normalizedState ? normalizedState : "All cities"}
            </span>
            <span className="shrink-0 tabular-nums">
              {matches.length} {matches.length === 1 ? "city" : "cities"}
            </span>
          </div>
          {matches.length > 0 ? (
            <ul role="listbox" className="max-h-60 overflow-y-auto py-1">
              {matches.map((cityName, idx) => {
                const isSelected = cityName.toLowerCase() === value.trim().toLowerCase();
                const isActive = idx === activeIndex;
                return (
                  <li key={cityName}>
                    <button
                      type="button"
                      onMouseDown={(event) => {
                        event.preventDefault();
                        selectCity(cityName);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer",
                        isActive || isSelected
                          ? "bg-primary/10 text-primary font-semibold"
                          : "text-foreground hover:bg-muted",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                        <span className="truncate">{cityName}</span>
                      </span>
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-3 py-3 text-center text-xs text-muted-foreground">
              No matching city{normalizedState ? ` in ${normalizedState}` : ""}.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
