"use client";

import { GoogleMap, InfoWindowF, MarkerF } from "@react-google-maps/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Star } from "lucide-react";
import { useGoogleMaps } from "@/components/GoogleMapsProvider";
import { MapRadiusCircle } from "@/components/MapRadiusCircle";
import { clampDisplayPointToRadius } from "@/lib/geo-client";
import { capitalizeWords } from "@/lib/utils";

type MapJob = {
  id: number;
  jobToken?: string;
  title: string;
  category?: string | null;
  status?: string;
  workMode?: string | null;
  locationAddress: string | null;
  locationDistrict?: string | null;
  locationState?: string | null;
  locationLat: number;
  locationLng: number;
  budgetMin?: number | null;
  budgetMax?: number | null;
  hourlyRate?: number | null;
  timingType?: string | null;
  clientName?: string | null;
  clientRating?: number;
  distanceKm?: number | null;
};

function formatMapAddress(job: MapJob): string {
  if (job.workMode === "REMOTE") return "Remote";
  if (job.locationAddress && job.locationAddress.trim()) {
    return capitalizeWords(job.locationAddress);
  }
  const fallback = [job.locationDistrict, job.locationState]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map((v) => capitalizeWords(v))
    .join(", ");
  return fallback || "Location flexible";
}

function budgetLabel(job: MapJob): string {
  if (job.timingType === "HOURLY") {
    return job.hourlyRate == null ? "Rate not set" : `₹${job.hourlyRate.toLocaleString()}/hr`;
  }
  if (job.budgetMin == null && job.budgetMax == null) return "Budget on request";
  return `₹${job.budgetMin?.toLocaleString() ?? "—"} – ₹${job.budgetMax?.toLocaleString() ?? "—"}`;
}

export default function ProfessionalJobsMap({
  center,
  jobs,
  radiusKm,
  userLocation,
  onSelectJob,
  onOpenJob,
  onDropPin,
}: {
  center: [number, number];
  jobs: MapJob[];
  radiusKm?: number | null;
  userLocation?: [number, number] | null;
  onSelectJob: (id: number) => void;
  onOpenJob?: (job: MapJob) => void;
  onDropPin?: (lat: number, lng: number) => void;
}) {
  const { isLoaded, isConfigured, hasError } = useGoogleMaps();
  const [centerLat, centerLng] = center;
  const mapCenter = useMemo(() => ({ lat: centerLat, lng: centerLng }), [centerLat, centerLng]);
  const [activeJobId, setActiveJobId] = useState<number | null>(null);
  const [dropPinMode, setDropPinMode] = useState(false);
  const mapRef = useRef<google.maps.Map | null>(null);

  const userLat = userLocation?.[0] ?? null;
  const userLng = userLocation?.[1] ?? null;
  const userLocationLiteral = useMemo(
    () => (userLat !== null && userLng !== null ? { lat: userLat, lng: userLng } : null),
    [userLat, userLng],
  );

  const displayJobs = useMemo(
    () =>
      jobs.map((job) => {
        if (!userLocationLiteral || !radiusKm || radiusKm <= 0 || job.workMode === "REMOTE") {
          return { ...job, displayLat: job.locationLat, displayLng: job.locationLng };
        }
        const clamped = clampDisplayPointToRadius(
          job.id,
          userLocationLiteral,
          { lat: job.locationLat, lng: job.locationLng },
          radiusKm,
          job.distanceKm,
        );
        return { ...job, displayLat: clamped.lat, displayLng: clamped.lng };
      }),
    [jobs, radiusKm, userLocationLiteral],
  );

  const activeJob = displayJobs.find((job) => job.id === activeJobId) ?? null;
  const circleOptions = useMemo<google.maps.CircleOptions>(
    () => ({
      fillColor: "#3b82f6",
      fillOpacity: 0.15,
      strokeColor: "#2563eb",
      strokeOpacity: 0.8,
      strokeWeight: 2,
      clickable: false,
      zIndex: 0,
    }),
    [],
  );

  const activeJobIdRef = useRef<number | null>(null);
  activeJobIdRef.current = activeJobId;
  const mapCenterRef = useRef(mapCenter);
  mapCenterRef.current = mapCenter;
  const userLocationLiteralRef = useRef(userLocationLiteral);
  userLocationLiteralRef.current = userLocationLiteral;

  // When search center or radius changes, clear any pinned InfoWindow so applyView fits the new radius.
  useEffect(() => {
    setActiveJobId(null);
  }, [userLat, userLng, radiusKm]);

  const applyView = useCallback(
    (map: google.maps.Map) => {
      const currentUserLoc = userLocationLiteralRef.current;
      if (currentUserLoc && radiusKm && radiusKm > 0) {
        const uLat = currentUserLoc.lat;
        const uLng = currentUserLoc.lng;
        const latDelta = radiusKm / 111.32;
        const latRad = (uLat * Math.PI) / 180;
        const cosLat = Math.cos(latRad);
        const lngDelta = cosLat !== 0 ? radiusKm / (111.32 * Math.abs(cosLat)) : latDelta;

        const bounds = new google.maps.LatLngBounds(
          new google.maps.LatLng(uLat - latDelta, uLng - lngDelta),
          new google.maps.LatLng(uLat + latDelta, uLng + lngDelta),
        );
        map.fitBounds(bounds);
        return;
      }

      if (displayJobs.length > 0) {
        if (displayJobs.length === 1 && displayJobs[0]) {
          map.panTo({ lat: displayJobs[0].displayLat, lng: displayJobs[0].displayLng });
          map.setZoom(14);
          return;
        }
        const bounds = new google.maps.LatLngBounds();
        displayJobs.forEach((j) => bounds.extend({ lat: j.displayLat, lng: j.displayLng }));
        map.fitBounds(bounds);
        return;
      }

      if (currentUserLoc) {
        map.setCenter(currentUserLoc);
        map.setZoom(11);
        return;
      }

      map.setCenter(mapCenterRef.current);
      map.setZoom(10);
    },
    [radiusKm, displayJobs],
  );

  useEffect(() => {
    if (jobs.length === 1 && jobs[0] && !userLocationLiteral) {
      setActiveJobId(jobs[0].id);
    } else if (activeJobIdRef.current !== null && !jobs.some((j) => j.id === activeJobIdRef.current)) {
      setActiveJobId(null);
    }
  }, [jobs, userLocationLiteral]);

  useEffect(() => {
    if (mapRef.current) {
      applyView(mapRef.current);
    }
  }, [applyView, userLat, userLng]);

  if (!isConfigured || hasError) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-xl bg-muted text-sm text-muted-foreground">
        Map preview is unavailable.
      </div>
    );
  }

  if (!isLoaded) {
    return <div className="h-full w-full animate-pulse rounded-xl bg-muted" />;
  }

  return (
    <div className="relative h-full w-full">
      {onDropPin && (
        <button
          type="button"
          onClick={() => setDropPinMode((prev) => !prev)}
          className={`absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold shadow-md backdrop-blur-md border transition cursor-pointer ${
            dropPinMode
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card/95 text-foreground hover:bg-muted"
          }`}
        >
          <MapPin className="h-3.5 w-3.5" />
          <span>{dropPinMode ? "Click on map to drop pin" : "Drop pin on map"}</span>
        </button>
      )}
      {radiusKm && radiusKm > 0 && userLocation && (
        <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 rounded-lg bg-card/90 px-2.5 py-1 text-xs font-semibold shadow-md backdrop-blur-md border border-primary/20 text-foreground">
          <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
          <span>Radius: {radiusKm} km</span>
        </div>
      )}
      <GoogleMap
        onLoad={(map) => {
          mapRef.current = map;
          applyView(map);
        }}
        onClick={(event) => {
          if (dropPinMode && onDropPin && event.latLng) {
            onDropPin(event.latLng.lat(), event.latLng.lng());
            setDropPinMode(false);
          }
        }}
        mapContainerStyle={{ width: "100%", height: "100%" }}
        center={mapCenter}
        zoom={jobs.length === 1 ? 14 : 10}
        options={{
          mapTypeControl: false,
          streetViewControl: false,
          draggableCursor: dropPinMode ? "crosshair" : undefined,
        }}
      >
        {userLocationLiteral && (
          <>
            <MarkerF
              position={userLocationLiteral}
              title="Search center (drag to move pin)"
              draggable={Boolean(onDropPin)}
              onDragEnd={(event) => {
                if (onDropPin && event.latLng) {
                  onDropPin(event.latLng.lat(), event.latLng.lng());
                }
              }}
              icon={
                typeof google !== "undefined"
                  ? {
                      path: google.maps.SymbolPath.CIRCLE,
                      scale: 8,
                      fillColor: "#2563eb",
                      fillOpacity: 1,
                      strokeColor: "#ffffff",
                      strokeWeight: 2.5,
                    }
                  : undefined
              }
            />
            {radiusKm && radiusKm > 0 && (
              <MapRadiusCircle
                center={userLocationLiteral}
                radiusMeters={radiusKm * 1000}
                options={circleOptions}
              />
            )}
          </>
        )}
      {displayJobs.map((job) => (
        <MarkerF
          key={job.id}
          position={{ lat: job.displayLat, lng: job.displayLng }}
          onClick={() => {
            setActiveJobId(job.id);
            onSelectJob(job.id);
          }}
        />
      ))}
      {activeJob ? (
        <InfoWindowF
          position={{ lat: activeJob.displayLat, lng: activeJob.displayLng }}
          onCloseClick={() => setActiveJobId(null)}
          options={{
            pixelOffset:
              typeof google !== "undefined" ? new google.maps.Size(0, -38) : undefined,
          }}
        >
          <div className="w-64 space-y-2 whitespace-normal break-words p-1 text-slate-900">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {capitalizeWords(activeJob.category ?? "General")}
              </span>
              {activeJob.status ? (
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                  {activeJob.status}
                </span>
              ) : null}
            </div>
            <p className="text-sm font-bold leading-snug text-slate-900">
              {capitalizeWords(activeJob.title)}
            </p>
            <div className="flex items-start gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 leading-snug">
                  {formatMapAddress(activeJob)}
                </p>
                {activeJob.distanceKm != null && (
                  <p className="text-[11px] font-medium text-blue-700">
                    {activeJob.distanceKm < 1
                      ? "< 1 km away"
                      : `${activeJob.distanceKm.toFixed(1)} km away`}
                  </p>
                )}
              </div>
            </div>
            {activeJob.clientName ? (
              <div className="flex items-center gap-3 text-xs text-slate-700">
                <span className="font-medium">{capitalizeWords(activeJob.clientName)}</span>
                {activeJob.clientRating != null && activeJob.clientRating > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                    <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                    {activeJob.clientRating.toFixed(1)}
                  </span>
                )}
              </div>
            ) : null}
            <div className="flex items-center justify-between border-t border-slate-100 pt-1.5">
              <p className="text-sm font-bold text-slate-900">{budgetLabel(activeJob)}</p>
              {onOpenJob && (
                <button
                  type="button"
                  onClick={() => onOpenJob(activeJob)}
                  className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                >
                  View details &rarr;
                </button>
              )}
            </div>
          </div>
        </InfoWindowF>
      ) : null}
      </GoogleMap>
    </div>
  );
}
