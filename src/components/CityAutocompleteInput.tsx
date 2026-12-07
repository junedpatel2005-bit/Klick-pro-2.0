"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { getAllCitiesAndDistricts, getDistrictsByState } from "@/lib/india-locations";

/**
 * City search input with prefix-matched dropdown suggestions (`startsWith` query).
 * When typing e.g. "ah", lists cities starting with "Ah..." directly below the input.
 */
export function CityAutocompleteInput({
  value,
  onChange,
  stateFilter,
  placeholder = "e.g., Mumbai, Surat, Ahmedabad, Bengaluru",
  className = "rounded-xl text-sm",
}: {
  value: string;
  onChange: (city: string) => void;
  stateFilter?: string;
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const candidates = useMemo(() => {
    const stateDistricts = stateFilter ? getDistrictsByState(stateFilter) : [];
    const all = getAllCitiesAndDistricts();
    if (!stateDistricts.length) return all;
    const set = new Set([...stateDistricts, ...all]);
    return Array.from(set);
  }, [stateFilter]);

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return [];
    const stateSet = stateFilter
      ? new Set(getDistrictsByState(stateFilter).map((d) => d.toLowerCase()))
      : null;

    return candidates
      .filter((name) => name.toLowerCase().startsWith(q))
      .sort((a, b) => {
        if (stateSet) {
          const aInState = stateSet.has(a.toLowerCase()) ? 0 : 1;
          const bInState = stateSet.has(b.toLowerCase()) ? 0 : 1;
          if (aInState !== bInState) return aInState - bInState;
        }
        return a.localeCompare(b);
      })
      .slice(0, 10);
  }, [value, candidates, stateFilter]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const showList = open && matches.length > 0 && !(matches.length === 1 && matches[0]!.toLowerCase() === value.trim().toLowerCase());

  return (
    <div ref={containerRef} className="relative">
      <Input
        className={className}
        value={value}
        onFocus={() => {
          if (value.trim().length > 0) setOpen(true);
        }}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next);
          setOpen(next.trim().length > 0);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
          } else if (event.key === "Enter" && showList && matches[0]) {
            event.preventDefault();
            onChange(matches[0]);
            setOpen(false);
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
      />
      {showList && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-52 overflow-y-auto rounded-xl border border-border bg-card py-1 shadow-lg"
        >
          {matches.map((cityName) => (
            <li key={cityName}>
              <button
                type="button"
                onMouseDown={(event) => {
                  // Prevent input blur before click registers
                  event.preventDefault();
                  onChange(cityName);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="truncate">{cityName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
