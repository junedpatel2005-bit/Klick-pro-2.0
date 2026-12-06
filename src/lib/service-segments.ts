import { capitalizeWords, formatReadableLabel } from "@/lib/utils";

export const SERVICE_SEGMENT_LABELS: Record<string, string> = {
  RESIDENTIAL: "Residential",
  COMMERCIAL: "Commercial",
  INDUSTRIAL: "Industrial",
  HEALTH_CARE: "Health Care",
  PERSONAL_CARE: "Personal Care & Home Services",
  EDUCATION: "Education",
};

/**
 * Maps a ServiceCategory.segment code (e.g. "COMMERCIAL") to its human-readable
 * Service Type / Industry label (e.g. "Commercial").
 */
export function getServiceSegmentLabel(segment: string | null | undefined): string | null {
  if (!segment) return null;
  const trimmed = segment.trim();
  if (!trimmed) return null;
  const normalizedKey = trimmed.toUpperCase().replace(/[\s-]+/g, "_");
  return SERVICE_SEGMENT_LABELS[normalizedKey] ?? capitalizeWords(formatReadableLabel(trimmed));
}
