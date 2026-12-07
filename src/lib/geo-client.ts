export type GeoPoint = { lat: number; lng: number };

const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const dPhi = toRadians(lat2 - lat1);
  const dLambda = toRadians(lng2 - lng1);
  const a =
    Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Privacy-obfuscated markers can be shifted 1.2–2.0 km from exact coordinates on the server.
 * When a small search radius (like 1 km) is active and an item's real distance is inside the
 * radius, keep its displayed marker proportionally within the visible radius circle so nearby
 * matches never render outside the active search boundary.
 */
export function clampDisplayPointToRadius(
  seedId: string | number,
  center: GeoPoint,
  point: GeoPoint,
  radiusKm: number,
  reportedDistanceKm?: number | null,
): GeoPoint {
  if (!Number.isFinite(radiusKm) || radiusKm <= 0) return point;
  if (reportedDistanceKm != null && reportedDistanceKm > radiusKm) return point;

  const markerDistance = haversineDistanceKm(center.lat, center.lng, point.lat, point.lng);
  if (!Number.isFinite(markerDistance) || markerDistance <= 0) return point;

  const maxVisualRadiusKm = radiusKm * 0.88;
  if (markerDistance <= maxVisualRadiusKm) return point;

  const numericSeed =
    typeof seedId === "number"
      ? Math.abs(seedId)
      : Array.from(String(seedId)).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const targetRatio = 0.35 + ((numericSeed % 7) / 6) * 0.5;
  const targetKm = Math.min(maxVisualRadiusKm, radiusKm * targetRatio);
  const scale = targetKm / markerDistance;

  return {
    lat: center.lat + (point.lat - center.lat) * scale,
    lng: center.lng + (point.lng - center.lng) * scale,
  };
}
