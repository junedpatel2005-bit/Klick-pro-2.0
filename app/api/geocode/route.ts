import { NextRequest, NextResponse } from "next/server";
import { buildRateLimitKey, rateLimit } from "@/lib/rate-limit";

type GoogleGeocodingResult = {
  formatted_address: string;
  geometry: { location: { lat: number; lng: number } };
  address_components: { long_name: string; short_name: string; types: string[] }[];
};

type GooglePlacePrediction = {
  place_id: string;
  description: string;
  structured_formatting?: {
    main_text?: string;
    secondary_text?: string;
  };
};

type GeocodeResult = {
  address: string;
  lat: number;
  lon: number;
  state: string | null;
  city: string | null;
  district: string | null;
};

type AutocompleteSuggestion = {
  placeId: string;
  address: string;
  mainText: string;
  secondaryText: string;
};

function extractAddressComponent(
  components: GoogleGeocodingResult["address_components"],
  type: string,
): string | null {
  return components.find((component) => component.types.includes(type))?.long_name ?? null;
}

function mapGoogleResult(result: GoogleGeocodingResult): GeocodeResult {
  const components = result.address_components ?? [];
  return {
    address: result.formatted_address,
    lat: result.geometry.location.lat,
    lon: result.geometry.location.lng,
    state: extractAddressComponent(components, "administrative_area_level_1"),
    city:
      extractAddressComponent(components, "locality") ??
      extractAddressComponent(components, "postal_town") ??
      extractAddressComponent(components, "sublocality_level_1") ??
      extractAddressComponent(components, "administrative_area_level_3") ??
      extractAddressComponent(components, "administrative_area_level_2"),
    district:
      extractAddressComponent(components, "administrative_area_level_2") ??
      extractAddressComponent(components, "administrative_area_level_3"),
  };
}

export async function GET(request: NextRequest) {
  if (!rateLimit(buildRateLimitKey("geocode", request), 40, 60_000))
    return NextResponse.json({ error: "Please wait before searching again." }, { status: 429 });
  const query = request.nextUrl.searchParams.get("q")?.trim();
  const placeId = request.nextUrl.searchParams.get("placeId")?.trim();
  const isAutocomplete = request.nextUrl.searchParams.get("autocomplete") === "1";
  const lat = request.nextUrl.searchParams.get("lat");
  const lon = request.nextUrl.searchParams.get("lon");
  if (!query && !placeId && (!lat || !lon)) return NextResponse.json({ results: [] });

  const serverKey =
    process.env.GOOGLE_MAPS_SERVER_KEY ?? process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
  if (!serverKey) {
    return NextResponse.json(
      { error: "Address search is not configured on the server." },
      { status: 503 },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    if (isAutocomplete && query) {
      const acUrl = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(query)}&components=country:in&key=${serverKey}`;
      const acRes = await fetch(acUrl, {
        next: { revalidate: 0 },
        signal: controller.signal,
      });
      if (acRes.ok) {
        const acData = (await acRes.json()) as {
          status: string;
          predictions?: GooglePlacePrediction[];
        };
        if (acData.status === "OK" && acData.predictions?.length) {
          const suggestions: AutocompleteSuggestion[] = acData.predictions.map((p) => ({
            placeId: p.place_id,
            address: p.description,
            mainText: p.structured_formatting?.main_text ?? p.description,
            secondaryText: p.structured_formatting?.secondary_text ?? "",
          }));
          return NextResponse.json({ suggestions });
        }
      }
    }

    const url = placeId
      ? `https://maps.googleapis.com/maps/api/geocode/json?place_id=${encodeURIComponent(placeId)}&key=${serverKey}`
      : query
        ? `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&key=${serverKey}`
        : `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(`${lat},${lon}`)}&key=${serverKey}`;

    const response = await fetch(url, {
      next: { revalidate: 0 },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("Geocoding service unavailable");
    const data = (await response.json()) as {
      status: string;
      results: GoogleGeocodingResult[];
      error_message?: string;
    };
    if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
      throw new Error(data.error_message ?? `Geocoding failed: ${data.status}`);
    }
    return NextResponse.json({
      results: data.results.map(mapGoogleResult),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return NextResponse.json(
      {
        error: timedOut
          ? "Address search timed out. Please try again or enter the address manually."
          : "Address search is unavailable. You can still enter an address manually.",
      },
      { status: 503 },
    );
  } finally {
    clearTimeout(timeout);
  }
}
