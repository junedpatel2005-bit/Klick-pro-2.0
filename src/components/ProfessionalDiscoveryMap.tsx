"use client";

import { GoogleMap, InfoWindowF, MarkerF } from "@react-google-maps/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, MapPin, Star } from "lucide-react";
import type { ProfessionalDiscoveryResult } from "@/lib/types/professional-discovery";
import { useGoogleMaps } from "@/components/GoogleMapsProvider";
import { MapRadiusCircle } from "@/components/MapRadiusCircle";
import { clampDisplayPointToRadius, haversineDistanceKm } from "@/lib/geo-client";
import { capitalizeWords } from "@/lib/utils";

export default function ProfessionalDiscoveryMap({
  professionals,
  selectedProfessionalId,
  selectedPoint,
  userLocation,
  userRadiusKm,
  onClearSelected,
  onDropPin,
}: {
  professionals: ProfessionalDiscoveryResult[];
  selectedProfessionalId?: string | null;
  selectedPoint?: { lat: number; lng: number } | null;
  userLocation?: { lat: number; lng: number } | null;
  userRadiusKm?: number | null;
  onClearSelected?: () => void;
  onDropPin?: (lat: number, lng: number) => void;
}) {
  const { isLoaded, isConfigured, hasError } = useGoogleMaps();
  const router = useRouter();
  const [dropPinMode, setDropPinMode] = useState(false);

  const selectedPro = selectedProfessionalId
    ? (professionals.find((p) => String(p.id) === String(selectedProfessionalId)) ?? null)
    : null;

  // When a professional is selected from their card, show only that professional's marker on the map.
  // Otherwise, show all professionals.
  const displayedProfessionals = useMemo(
    () => (selectedPro ? [selectedPro] : professionals),
    [selectedPro, professionals],
  );

  const points = displayedProfessionals
    .map((professional) => professional.displayPoint)
    .filter((point): point is { lat: number; lng: number } => Boolean(point));
  const initialPoint =
    selectedPro?.displayPoint ??
    selectedPoint ??
    (userLocation ?? points[0] ?? { lat: 19.076, lng: 72.8777 });

  const mapRef = useRef<google.maps.Map | null>(null);
  const [activeProfessionalId, setActiveProfessionalId] = useState<string | null>(
    selectedProfessionalId ?? (selectedPoint ? findProAtPoint(professionals, selectedPoint) : null),
  );

  const userLat = userLocation?.lat ?? null;
  const userLng = userLocation?.lng ?? null;
  const userLocationLiteral = useMemo(
    () => (userLat !== null && userLng !== null ? { lat: userLat, lng: userLng } : null),
    [userLat, userLng],
  );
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

  // Synchronize active professional popup whenever card selection changes
  useEffect(() => {
    if (selectedProfessionalId) {
      setActiveProfessionalId(selectedProfessionalId);
    } else if (selectedPoint) {
      const foundId = findProAtPoint(professionals, selectedPoint);
      setActiveProfessionalId(foundId);
    } else {
      setActiveProfessionalId(null);
    }
  }, [selectedProfessionalId, selectedPoint, professionals]);

  // Clear pinned InfoWindow when search origin or radius changes so applyView fits the new radius
  useEffect(() => {
    if (!selectedProfessionalId && !selectedPoint) {
      setActiveProfessionalId(null);
    }
  }, [userLat, userLng, userRadiusKm, selectedProfessionalId, selectedPoint]);

  const resolvedDisplayedProfessionals = useMemo(
    () =>
      displayedProfessionals.map((professional) => {
        if (
          !professional.displayPoint ||
          !userLocationLiteral ||
          !userRadiusKm ||
          userRadiusKm <= 0
        ) {
          return professional;
        }
        return {
          ...professional,
          displayPoint: clampDisplayPointToRadius(
            professional.id,
            userLocationLiteral,
            professional.displayPoint,
            userRadiusKm,
            professional.approximateDistanceKm,
          ),
        };
      }),
    [displayedProfessionals, userLocationLiteral, userRadiusKm],
  );

  const activeProfessional =
    resolvedDisplayedProfessionals.find(
      (professional) => professional.id === activeProfessionalId,
    ) ??
    resolvedDisplayedProfessionals.find((p) => String(p.id) === String(selectedProfessionalId)) ??
    selectedPro ??
    null;

  const applyView = useCallback(
    (map: google.maps.Map) => {
      const targetPoint =
        activeProfessional?.displayPoint ?? selectedPro?.displayPoint ?? selectedPoint;

      if (targetPoint) {
        map.panTo(targetPoint);
        map.setZoom(14);
        return;
      }

      if (userLocationLiteral && userRadiusKm && userRadiusKm > 0) {
        // Calculate bounding box for any radius from 1 to 100+ km
        const latDelta = userRadiusKm / 111.32;
        const latRad = (userLocationLiteral.lat * Math.PI) / 180;
        const cosLat = Math.cos(latRad);
        const lngDelta = cosLat !== 0 ? userRadiusKm / (111.32 * Math.abs(cosLat)) : latDelta;

        const bounds = new google.maps.LatLngBounds(
          new google.maps.LatLng(userLocationLiteral.lat - latDelta, userLocationLiteral.lng - lngDelta),
          new google.maps.LatLng(userLocationLiteral.lat + latDelta, userLocationLiteral.lng + lngDelta),
        );

        map.fitBounds(bounds);
        return;
      }

      if (points.length > 0) {
        const bounds = new google.maps.LatLngBounds();
        points.forEach((p) => bounds.extend(p));
        map.fitBounds(bounds);
        return;
      }

      if (userLocationLiteral) {
        map.setCenter(userLocationLiteral);
        map.setZoom(12);
      }
    },
    [selectedPro, activeProfessional, selectedPoint, points, userLocationLiteral, userRadiusKm],
  );

  useEffect(() => {
    if (mapRef.current) {
      applyView(mapRef.current);
    }
  }, [applyView]);

  if (!isConfigured || hasError) {
    return (
      <div className="flex h-[520px] w-full items-center justify-center overflow-hidden rounded-2xl border bg-muted text-sm text-muted-foreground">
        Map preview is unavailable.
      </div>
    );
  }

  if (!isLoaded) {
    return <div className="h-[520px] w-full animate-pulse rounded-2xl border bg-muted" />;
  }

  return (
    <div className="relative h-[520px] w-full overflow-hidden rounded-2xl border">
      {!selectedPro && onDropPin && (
        <button
          type="button"
          onClick={() => setDropPinMode((prev) => !prev)}
          className={`absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-md backdrop-blur-md border transition cursor-pointer ${
            dropPinMode
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card/95 text-foreground hover:bg-muted"
          }`}
        >
          <MapPin className="h-3.5 w-3.5" />
          <span>{dropPinMode ? "Click on map to drop pin" : "Drop pin on map"}</span>
        </button>
      )}
      {selectedPro && (
        <div className="absolute top-3 left-3 z-10 flex items-center gap-2.5 rounded-2xl bg-card/80 px-4 py-2 text-xs font-semibold shadow-xl backdrop-blur-md border border-primary/20 ring-1 ring-primary/10">
          <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <MapPin className="h-4 w-4" />
          </div>
          <div>
            <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-bold">
              Isolated Professional
            </span>
            <span className="text-foreground text-sm font-bold">{capitalizeWords(selectedPro.name)}</span>
          </div>
          {onClearSelected && (
            <button
              type="button"
              onClick={onClearSelected}
              className="ml-3 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 transition shadow-xs"
            >
              Show all on map
            </button>
          )}
        </div>
      )}
      {userRadiusKm && userRadiusKm > 0 && userLocationLiteral && !selectedPro && (
        <div className="absolute top-3 right-3 z-10 flex items-center gap-2 rounded-xl bg-card/90 px-3 py-1.5 text-xs font-semibold shadow-md backdrop-blur-md border border-primary/20 text-foreground ring-1 ring-primary/10">
          <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
          <span>Radius: {userRadiusKm} km</span>
        </div>
      )}
      {resolvedDisplayedProfessionals.length === 0 &&
        userRadiusKm &&
        userRadiusKm > 0 &&
        userLocationLiteral &&
        !selectedPro && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-border bg-card/95 px-3.5 py-1.5 text-xs font-medium text-muted-foreground shadow-md backdrop-blur-md">
            No professionals found within {userRadiusKm} km — drag slider to expand radius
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
        center={initialPoint}
        zoom={selectedPro ? 14 : points.length > 0 ? 6 : 3}
        options={{
          mapTypeControl: false,
          streetViewControl: false,
          draggableCursor: dropPinMode ? "crosshair" : undefined,
        }}
      >
        {userLocationLiteral && !selectedPro && (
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
                      scale: 9,
                      fillColor: "#2563eb",
                      fillOpacity: 1,
                      strokeColor: "#ffffff",
                      strokeWeight: 3,
                    }
                  : undefined
              }
            />
            {userRadiusKm && userRadiusKm > 0 && (
              <MapRadiusCircle
                center={userLocationLiteral}
                radiusMeters={userRadiusKm * 1000}
                options={circleOptions}
              />
            )}
          </>
        )}
        {resolvedDisplayedProfessionals.map((professional) => {
          const point = professional.displayPoint;
          if (!point) return null;
          return (
            <MarkerF
              key={professional.id}
              position={point}
              onClick={() => {
                setActiveProfessionalId(professional.id);
              }}
            />
          );
        })}
        {activeProfessional?.displayPoint ? (
          <InfoWindowF
            key={activeProfessional.id}
            position={activeProfessional.displayPoint}
            onCloseClick={() => {
              setActiveProfessionalId(null);
            }}
            options={{
              pixelOffset:
                typeof google !== "undefined" ? new google.maps.Size(0, -38) : undefined,
            }}
          >
            <ProfessionalTooltipContent professional={activeProfessional} />
          </InfoWindowF>
        ) : null}
      </GoogleMap>
    </div>
  );
}

function ProfessionalTooltipContent({
  professional,
}: {
  professional: ProfessionalDiscoveryResult;
}) {
  const router = useRouter();
  const goToProfile = () => router.push(`/pro/${professional.profileToken ?? professional.id}`);
  return (
    <div className="w-64 space-y-2 whitespace-normal break-words p-1 text-slate-900">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-sm text-slate-900 truncate">
              {capitalizeWords(professional.name)}
            </span>
            {professional.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" />}
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
            {capitalizeWords(professional.title)}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
          <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
          {professional.rating.toFixed(1)}
          <span className="font-normal text-amber-600/80">({professional.reviewCount})</span>
        </span>
      </div>

      {(professional.location || professional.approximateDistanceKm != null) && (
        <div className="flex items-start gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
          <div className="min-w-0">
            {professional.location && (
              <p className="font-semibold text-slate-900 leading-snug">
                {capitalizeWords(professional.location)}
              </p>
            )}
            {professional.approximateDistanceKm != null && (
              <p className="text-[11px] font-medium text-blue-700">
                {professional.approximateDistanceKm < 1
                  ? "< 1 km away"
                  : `${professional.approximateDistanceKm.toFixed(1)} km away`}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-slate-100 pt-1.5">
        <p className="text-sm font-bold text-slate-900">
          {professional.hourlyRate === null
            ? "Contact for rate"
            : `₹${professional.hourlyRate.toLocaleString("en-IN")}/hr`}
        </p>
        <button
          type="button"
          onClick={goToProfile}
          className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
        >
          View profile &rarr;
        </button>
      </div>
    </div>
  );
}

function findProAtPoint(
  professionals: ProfessionalDiscoveryResult[],
  point: { lat: number; lng: number },
): string | null {
  const closest = professionals
    .map((professional) => ({ professional, point: professional.displayPoint }))
    .filter(
      (
        entry,
      ): entry is {
        professional: ProfessionalDiscoveryResult;
        point: { lat: number; lng: number };
      } => entry.point !== undefined,
    )
    .reduce<{ id: string; distance: number } | null>((acc, entry) => {
      const distance = haversineDistanceKm(entry.point.lat, entry.point.lng, point.lat, point.lng);
      if (!acc || distance < acc.distance) return { id: entry.professional.id, distance };
      return acc;
    }, null);
  return closest?.id ?? null;
}
