"use client";

import { GoogleMap, MarkerF } from "@react-google-maps/api";
import { useMemo } from "react";
import { useGoogleMaps } from "@/components/GoogleMapsProvider";
import { MapRadiusCircle } from "@/components/MapRadiusCircle";

export default function ProfessionalLocationMap({
  point,
}: {
  point: { lat: number; lng: number };
}) {
  const { isLoaded, isConfigured, hasError } = useGoogleMaps();
  const center = useMemo(() => ({ lat: point.lat, lng: point.lng }), [point.lat, point.lng]);
  const circleOptions = useMemo<google.maps.CircleOptions>(
    () => ({ strokeColor: "#2563eb", fillOpacity: 0.12, clickable: false }),
    [],
  );

  if (!isConfigured || hasError) {
    return (
      <div className="flex h-64 w-full items-center justify-center rounded-xl border border-border bg-muted text-sm text-muted-foreground">
        Map preview is unavailable.
      </div>
    );
  }

  if (!isLoaded) {
    return <div className="h-64 w-full animate-pulse rounded-xl border border-border bg-muted" />;
  }

  return (
    <div className="isolate h-64 w-full overflow-hidden rounded-xl border border-border">
      <GoogleMap
        mapContainerStyle={{ width: "100%", height: "100%" }}
        center={center}
        zoom={12}
        options={{
          disableDefaultUI: true,
          clickableIcons: false,
          scrollwheel: false,
          zoomControl: false,
        }}
      >
        <MapRadiusCircle
          center={center}
          radiusMeters={1200}
          options={circleOptions}
        />
        <MarkerF position={center} />
      </GoogleMap>
    </div>
  );
}
