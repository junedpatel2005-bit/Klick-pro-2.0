"use client";

import { GoogleMap, MarkerF } from "@react-google-maps/api";
import { useEffect, useMemo, useRef } from "react";
import { useGoogleMaps } from "@/components/GoogleMapsProvider";
import { MapRadiusCircle } from "@/components/MapRadiusCircle";

const containerStyle: React.CSSProperties = {
  width: "100%",
  height: "18rem",
  borderRadius: "0.75rem",
};

export default function GoogleAddressMap({
  point,
  onPointChange,
  radiusKm,
  hasCoordinates = true,
}: {
  point: [number, number];
  onPointChange: (lat: number, lon: number) => void;
  radiusKm?: number | null;
  hasCoordinates?: boolean;
}) {
  const { isLoaded, isConfigured, hasError } = useGoogleMaps();
  const pointChangeRef = useRef(onPointChange);
  const mapRef = useRef<google.maps.Map | null>(null);
  const [lat, lng] = point;
  const centerLiteral = useMemo(() => ({ lat, lng }), [lat, lng]);
  const circleOptions = useMemo<google.maps.CircleOptions>(
    () => ({
      fillColor: "#0284c7",
      fillOpacity: 0.16,
      strokeColor: "#0284c7",
      strokeOpacity: 0.8,
      strokeWeight: 2,
      clickable: false,
      zIndex: 1,
    }),
    [],
  );

  useEffect(() => {
    pointChangeRef.current = onPointChange;
  }, [onPointChange]);

  useEffect(() => {
    if (!mapRef.current) return;
    if (!hasCoordinates) {
      mapRef.current.panTo(centerLiteral);
      mapRef.current.setZoom(5);
      return;
    }
    if (radiusKm && radiusKm > 0 && lat && lng) {
      const latDelta = (radiusKm * 1.1) / 111.32;
      const cosLat = Math.cos((lat * Math.PI) / 180);
      const lngDelta = (radiusKm * 1.1) / (111.32 * (Math.abs(cosLat) > 0.001 ? cosLat : 1));
      const bounds = new google.maps.LatLngBounds(
        { lat: lat - latDelta, lng: lng - lngDelta },
        { lat: lat + latDelta, lng: lng + lngDelta },
      );
      mapRef.current.fitBounds(bounds);
    } else if (lat && lng) {
      mapRef.current.panTo(centerLiteral);
      mapRef.current.setZoom(13);
    }
  }, [radiusKm, lat, lng, centerLiteral, hasCoordinates]);

  if (!isConfigured || hasError) {
    return (
      <div className="flex h-72 w-full flex-col items-center justify-center rounded-lg border bg-muted/50 p-4 text-center text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Interactive map preview is unavailable</p>
        <p className="mt-1 text-xs">
          {hasError
            ? "Google Maps billing or project activation required."
            : "Google Maps is not configured."}{" "}
          You can still enter your address manually.
        </p>
      </div>
    );
  }

  if (!isLoaded) {
    return <div className="h-72 w-full animate-pulse rounded-lg bg-muted" />;
  }

  return (
    <GoogleMap
      onLoad={(map) => {
        mapRef.current = map;
        if (hasCoordinates && radiusKm && radiusKm > 0 && lat && lng) {
          const latDelta = (radiusKm * 1.1) / 111.32;
          const cosLat = Math.cos((lat * Math.PI) / 180);
          const lngDelta = (radiusKm * 1.1) / (111.32 * (Math.abs(cosLat) > 0.001 ? cosLat : 1));
          const bounds = new google.maps.LatLngBounds(
            { lat: lat - latDelta, lng: lng - lngDelta },
            { lat: lat + latDelta, lng: lng + lngDelta },
          );
          map.fitBounds(bounds);
        }
      }}
      mapContainerStyle={containerStyle}
      center={centerLiteral}
      zoom={!hasCoordinates ? 5 : radiusKm && radiusKm <= 12 ? 12 : radiusKm && radiusKm <= 35 ? 11 : 13}
      options={{
        gestureHandling: "greedy",
        clickableIcons: false,
      }}
      onClick={(event) => {
        if (event.latLng) {
          pointChangeRef.current(event.latLng.lat(), event.latLng.lng());
        }
      }}
    >
      <MarkerF
        position={centerLiteral}
        draggable
        onDragEnd={(event) => {
          if (event.latLng) {
            pointChangeRef.current(event.latLng.lat(), event.latLng.lng());
          }
        }}
      />
      {hasCoordinates && radiusKm && radiusKm > 0 ? (
        <MapRadiusCircle
          center={centerLiteral}
          radiusMeters={radiusKm * 1000}
          options={circleOptions}
        />
      ) : null}
    </GoogleMap>
  );
}
