"use client";

import { GoogleMap, MarkerF } from "@react-google-maps/api";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { ProfessionalDiscoveryResult } from "@/lib/types/professional-discovery";
import { useGoogleMaps } from "@/components/GoogleMapsProvider";
import { clampDisplayPointToRadius } from "@/lib/geo-client";

export default function ProfessionalsPreviewMap({
  professionals,
  userLocation,
  userRadiusKm,
}: {
  professionals: ProfessionalDiscoveryResult[];
  userLocation?: { lat: number; lng: number } | null;
  userRadiusKm?: number | null;
}) {
  const { isLoaded, isConfigured, hasError } = useGoogleMaps();
  const pinned = useMemo(
    () =>
      professionals
        .map((professional) => {
          if (!professional.displayPoint) return null;
          const point =
            userLocation && userRadiusKm && userRadiusKm > 0
              ? clampDisplayPointToRadius(
                  professional.id,
                  userLocation,
                  professional.displayPoint,
                  userRadiusKm,
                  professional.approximateDistanceKm,
                )
              : professional.displayPoint;
          return { id: professional.id, point };
        })
        .filter(
          (entry): entry is { id: string; point: { lat: number; lng: number } } => entry !== null,
        ),
    [professionals, userLocation, userRadiusKm],
  );
  const points = useMemo(() => pinned.map((entry) => entry.point), [pinned]);
  const mapRef = useRef<google.maps.Map | null>(null);

  const applyView = useCallback(
    (map: google.maps.Map) => {
      if (points.length === 0) return;
      if (points.length === 1) {
        const first = points[0];
        if (first) {
          map.setCenter(first);
          map.setZoom(10);
        }
        return;
      }
      const bounds = new google.maps.LatLngBounds();
      points.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, 12);
    },
    [points],
  );

  useEffect(() => {
    if (mapRef.current) applyView(mapRef.current);
  }, [applyView]);

  if (!isConfigured || hasError) {
    return (
      <div className="pointer-events-none flex h-full w-full items-center justify-center overflow-hidden rounded-xl bg-muted text-sm text-muted-foreground">
        Map preview is unavailable.
      </div>
    );
  }

  if (!isLoaded) {
    return <div className="h-full w-full animate-pulse rounded-xl bg-muted" />;
  }

  if (points.length === 0 && !userLocation) {
    return (
      <div className="pointer-events-none flex h-full w-full items-center justify-center overflow-hidden rounded-xl bg-muted text-sm text-muted-foreground">
        No mapped locations for these professionals.
      </div>
    );
  }

  return (
    <div className="pointer-events-none h-full w-full overflow-hidden rounded-xl">
      <GoogleMap
        onLoad={(map) => {
          mapRef.current = map;
          applyView(map);
        }}
        mapContainerStyle={{ width: "100%", height: "100%" }}
        center={points[0] ?? userLocation ?? { lat: 19.076, lng: 72.8777 }}
        zoom={points.length > 0 ? 9 : 11}
        options={{
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: "none",
          zoomControl: false,
          scrollwheel: false,
          disableDoubleClickZoom: true,
          keyboardShortcuts: false,
          minZoom: 4,
        }}
      >
        {pinned.map((entry) => (
          <MarkerF key={entry.id} position={entry.point} />
        ))}
      </GoogleMap>
    </div>
  );
}
