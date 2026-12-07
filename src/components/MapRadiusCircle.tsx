"use client";

import { useEffect, useRef } from "react";
import { useGoogleMap } from "@react-google-maps/api";

/**
 * Renders at most one imperative `google.maps.Circle` on the active map.
 * Using `useGoogleMap()` with deterministic `setMap(null)` cleanup prevents
 * `@react-google-maps/api` `<Circle>` StrictMode / React 19 leaks that leave
 * stale duplicate circles behind when location or radius changes.
 */
export function MapRadiusCircle({
  center,
  radiusMeters,
  options,
}: {
  center: google.maps.LatLngLiteral;
  radiusMeters: number;
  options?: google.maps.CircleOptions;
}) {
  const map = useGoogleMap();
  const circleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map) return;

    if (!circleRef.current) {
      circleRef.current = new google.maps.Circle({
        map,
        center,
        radius: radiusMeters,
        ...options,
      });
    } else {
      circleRef.current.setMap(map);
      circleRef.current.setCenter(center);
      circleRef.current.setRadius(radiusMeters);
      if (options) {
        circleRef.current.setOptions(options);
      }
    }
  }, [map, center, radiusMeters, options]);

  useEffect(() => {
    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, []);

  return null;
}
