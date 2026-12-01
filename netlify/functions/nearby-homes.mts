import type { Config, Context } from "@netlify/functions";

interface RawProperty {
  zpid?: string | number;
  address?: string;
  street?: string;
  city?: string;
  state?: string;
  zipcode?: string;
  price?: string | number;
  extracted_price?: number;
  zestimate?: number;
  rent_zestimate?: number;
  price_change?: number;
  price_reduction?: string;
  tax_assessed_value?: number;
  beds?: number;
  baths?: number;
  sqft?: number;
  lot_sqft?: number;
  lot_area_unit?: string;
  home_type?: string;
  home_status?: string;
  status_text?: string;
  listing_type?: string;
  days_on_zillow?: number;
  latitude?: number;
  longitude?: number;
  thumbnail?: string;
  images?: Array<string | { url?: string }>;
  has_3d_model?: boolean;
  link?: string;
  broker?: string;
  tag?: { type?: string; text?: string };
}

interface SearchApiResponse {
  properties?: RawProperty[];
  error?: string;
  search_information?: {
    total_results?: number;
  };
}

interface NormalizedHome {
  id: string;
  street: string;
  address: string;
  city: string | null;
  state: string | null;
  zipcode: string | null;
  price: string;
  extractedPrice: number | null;
  priceChange: number | null;
  priceReduction: string | null;
  estimatedValue: number | null;
  estimatedRent: number | null;
  taxAssessedValue: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  lotSize: number | null;
  lotUnit: string | null;
  homeType: string | null;
  statusText: string | null;
  listingType: string | null;
  daysOnMarket: number | null;
  latitude: number | null;
  longitude: number | null;
  images: string[];
  has3dTour: boolean;
  broker: string | null;
  tag: string | null;
  listingUrl: string | null;
  distanceMiles: number | null;
  distanceFeet: number | null;
  direction: string | null;
}

const EARTH_RADIUS_MILES = 3958.7613;
const FEET_PER_MILE = 5280;
const DEFAULT_RADIUS_MILES = 0.2;
const COMPASS_DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

function calculateDistanceMiles(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_MILES * c;
}

function calculateCompassDirection(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): string {
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);
  const dLon = toRadians(lon2 - lon1);

  const y = Math.sin(dLon) * Math.cos(rLat2);
  const x =
    Math.cos(rLat1) * Math.sin(rLat2) -
    Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLon);

  const bearing = (toDegrees(Math.atan2(y, x)) + 360) % 360;
  const index = Math.round(bearing / 45) % 8;
  return COMPASS_DIRECTIONS[index];
}

function extractImages(raw: RawProperty): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();

  const addIfValid = (value: unknown) => {
    if (typeof value !== "string") return;
    const trimmed = value.trim();
    if (!trimmed.startsWith("https://")) return;
    if (seen.has(trimmed)) return;
    seen.add(trimmed);
    urls.push(trimmed);
  };

  if (Array.isArray(raw.images)) {
    for (const item of raw.images) {
      if (typeof item === "string") {
        addIfValid(item);
      } else if (item && typeof item === "object") {
        addIfValid(item.url);
      }
    }
  }

  addIfValid(raw.thumbnail);
  return urls;
}

function formatHomeType(rawType?: string): string | null {
  if (!rawType) return null;
  const labels: Record<string, string> = {
    SINGLE_FAMILY: "Single Family",
    CONDO: "Condo",
    TOWNHOUSE: "Townhouse",
    MULTI_FAMILY: "Multi-Family",
    APARTMENT: "Apartment",
    LOT: "Land",
    LAND: "Land",
    MANUFACTURED: "Manufactured",
  };
  const key = rawType.toUpperCase();
  if (labels[key]) return labels[key];
  return rawType
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatPrice(rawPrice?: string | number, extractedPrice?: number): string {
  if (typeof rawPrice === "string" && rawPrice.trim()) {
    return rawPrice.trim();
  }
  const numeric = typeof rawPrice === "number" ? rawPrice : extractedPrice;
  if (typeof numeric === "number" && Number.isFinite(numeric)) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(numeric);
  }
  return "Price unavailable";
}

function cleanBroker(broker?: string): string | null {
  if (!broker) return null;
  const cleaned = broker.replace(/^Listing by:\s*/i, "").trim();
  return cleaned || null;
}

function sanitizeExternalUrl(url?: string): string | null {
  if (!url || typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function normalizeProperty(
  raw: RawProperty,
  originLat: number,
  originLon: number,
  index: number
): NormalizedHome {
  const hasCoords =
    typeof raw.latitude === "number" &&
    Number.isFinite(raw.latitude) &&
    typeof raw.longitude === "number" &&
    Number.isFinite(raw.longitude);

  const distanceMiles = hasCoords
    ? calculateDistanceMiles(originLat, originLon, raw.latitude!, raw.longitude!)
    : null;
  const distanceFeet =
    distanceMiles !== null ? Math.round(distanceMiles * FEET_PER_MILE) : null;
  const direction = hasCoords
    ? calculateCompassDirection(originLat, originLon, raw.latitude!, raw.longitude!)
    : null;

  const fullAddress =
    raw.address?.trim() ||
    [raw.street, raw.city, raw.state, raw.zipcode].filter(Boolean).join(", ") ||
    "Address unavailable";

  const street =
    raw.street?.trim() ||
    fullAddress.split(",")[0]?.trim() ||
    "Address unavailable";

  return {
    id: raw.zpid != null ? String(raw.zpid) : `home-${index}`,
    street,
    address: fullAddress,
    city: raw.city?.trim() || null,
    state: raw.state?.trim() || null,
    zipcode: raw.zipcode?.trim() || null,
    price: formatPrice(raw.price, raw.extracted_price),
    extractedPrice:
      typeof raw.extracted_price === "number" && Number.isFinite(raw.extracted_price)
        ? raw.extracted_price
        : null,
    priceChange:
      typeof raw.price_change === "number" && Number.isFinite(raw.price_change)
        ? raw.price_change
        : null,
    priceReduction: raw.price_reduction?.trim() || null,
    estimatedValue:
      typeof raw.zestimate === "number" && Number.isFinite(raw.zestimate)
        ? raw.zestimate
        : null,
    estimatedRent:
      typeof raw.rent_zestimate === "number" && Number.isFinite(raw.rent_zestimate)
        ? raw.rent_zestimate
        : null,
    taxAssessedValue:
      typeof raw.tax_assessed_value === "number" && Number.isFinite(raw.tax_assessed_value)
        ? raw.tax_assessed_value
        : null,
    beds:
      typeof raw.beds === "number" && Number.isFinite(raw.beds) ? raw.beds : null,
    baths:
      typeof raw.baths === "number" && Number.isFinite(raw.baths) ? raw.baths : null,
    sqft:
      typeof raw.sqft === "number" && Number.isFinite(raw.sqft) ? raw.sqft : null,
    lotSize:
      typeof raw.lot_sqft === "number" && Number.isFinite(raw.lot_sqft)
        ? raw.lot_sqft
        : null,
    lotUnit: raw.lot_area_unit?.trim() || null,
    homeType: formatHomeType(raw.home_type),
    statusText: raw.status_text?.trim() || null,
    listingType: raw.listing_type?.trim() || null,
    daysOnMarket:
      typeof raw.days_on_zillow === "number" && Number.isFinite(raw.days_on_zillow)
        ? raw.days_on_zillow
        : null,
    latitude: hasCoords ? raw.latitude! : null,
    longitude: hasCoords ? raw.longitude! : null,
    images: extractImages(raw),
    has3dTour: Boolean(raw.has_3d_model),
    broker: cleanBroker(raw.broker),
    tag: raw.tag?.text?.trim() || null,
    listingUrl: sanitizeExternalUrl(raw.link),
    distanceMiles,
    distanceFeet,
    direction,
  };
}

export default async (req: Request, _context: Context): Promise<Response> => {
  const url = new URL(req.url);
  const latParam = url.searchParams.get("lat");
  const lonParam = url.searchParams.get("lon");
  const radiusParam = url.searchParams.get("radius");

  const lat = latParam !== null ? Number(latParam) : Number.NaN;
  const lon = lonParam !== null ? Number(lonParam) : Number.NaN;
  const parsedRadius =
    radiusParam !== null ? Number(radiusParam) : DEFAULT_RADIUS_MILES;

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return Response.json(
      { error: "Valid latitude and longitude coordinates are required." },
      { status: 400 }
    );
  }

  const radius =
    Number.isFinite(parsedRadius) && parsedRadius > 0
      ? Math.min(Math.max(parsedRadius, 0.05), 5)
      : DEFAULT_RADIUS_MILES;

  const apiKey = Netlify.env.get("SEARCHAPI_API_KEY");
  if (!apiKey) {
    console.error("Missing SEARCHAPI_API_KEY environment variable.");
    return Response.json(
      { error: "Listing service is not configured yet." },
      { status: 500 }
    );
  }

  const upstreamUrl = new URL("https://www.searchapi.io/api/v1/search");
  upstreamUrl.searchParams.set("engine", "zillow");
  upstreamUrl.searchParams.set("lat", lat.toFixed(6));
  upstreamUrl.searchParams.set("lon", lon.toFixed(6));
  upstreamUrl.searchParams.set("radius", String(radius));
  upstreamUrl.searchParams.set("listing_status", "for_sale");
  upstreamUrl.searchParams.set("api_key", apiKey);

  try {
    const upstreamRes = await fetch(upstreamUrl.toString(), {
      headers: {
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(20000),
    });

    const data = (await upstreamRes.json().catch(() => ({}))) as SearchApiResponse;

    if (!upstreamRes.ok) {
      console.error("Upstream listing lookup failed:", upstreamRes.status, data.error);
      return Response.json(
        { error: "Unable to look up nearby homes right now. Please try again." },
        { status: 502 }
      );
    }

    const rawList = Array.isArray(data.properties) ? data.properties : [];

    // Deduplicate by zpid/id just in case
    const uniqueRaw: RawProperty[] = [];
    const seenIds = new Set<string>();
    for (const item of rawList) {
      const key = item.zpid != null ? String(item.zpid) : item.address ?? "";
      if (key && seenIds.has(key)) continue;
      if (key) seenIds.add(key);
      uniqueRaw.push(item);
    }

    const homes = uniqueRaw
      .map((item, idx) => normalizeProperty(item, lat, lon, idx))
      .sort((a, b) => {
        if (a.distanceMiles === null && b.distanceMiles === null) return 0;
        if (a.distanceMiles === null) return 1;
        if (b.distanceMiles === null) return -1;
        return a.distanceMiles - b.distanceMiles;
      });

    return Response.json(
      {
        count: homes.length,
        radius,
        origin: { lat, lon },
        homes,
      },
      {
        headers: {
          "cache-control": "private, max-age=60",
        },
      }
    );
  } catch (err) {
    console.error("Failed to fetch nearby homes:", err);
    return Response.json(
      { error: "The lookup timed out or failed. Please try again." },
      { status: 504 }
    );
  }
};

export const config: Config = {
  path: "/api/nearby-homes",
  method: "GET",
};
