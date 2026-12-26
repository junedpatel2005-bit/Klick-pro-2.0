import { db } from "@/lib/db";
import { getDistanceBoundingBox, getDistanceKm, createDisplayPoint } from "@/lib/geo";
import { getCityCoordinates, INDIAN_CITY_COORDINATES } from "@/lib/city-coordinates";
import { encryptRouteToken } from "@/lib/secure-link";
import { capitalizeFirst, capitalizeWords } from "@/lib/utils";
import type { Prisma } from "@generated/prisma/client";
import type { ProfessionalDiscoveryResult } from "@/lib/types/professional-discovery";

export type ProfessionalDiscoveryFilter = {
  query?: string;
  segment?: string;
  parentCategoryId?: number;
  categoryId?: number;
  subcategoryId?: number;
  category?: string;
  city?: string;
  state?: string;
  district?: string;
  minRating?: number;
  verified?: boolean;
  availability?: string;
  distanceKm?: number;
  originLat?: number;
  originLng?: number;
  sort?: "recommended" | "rating" | "distance" | "most-reviewed" | "price";
  page?: number;
  limit?: number;
  ids?: number[];
};

const MAX_RESULTS_PER_PAGE = 50;
const DEFAULT_RESULTS_PER_PAGE = 20;
const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  Ahmedabad: { lat: 23.0225, lng: 72.5714 },
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Chandigarh: { lat: 30.7333, lng: 76.7794 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Delhi: { lat: 28.7041, lng: 77.1025 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Jaipur: { lat: 26.9124, lng: 75.7873 },
  Kolkata: { lat: 22.5726, lng: 88.3639 },
  Lucknow: { lat: 26.8467, lng: 80.9462 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Pune: { lat: 18.5204, lng: 73.8567 },
  Surat: { lat: 21.1702, lng: 72.8311 },
};
const STATE_COORDINATE_BOUNDS: Record<
  string,
  { minLat: number; maxLat: number; minLng: number; maxLng: number }
> = {
  Gujarat: { minLat: 20.0, maxLat: 24.8, minLng: 68.0, maxLng: 74.5 },
};

let hierarchyCache: {
  expiresAt: number;
  data: {
    hierarchy: Array<{ id: number; parentId: number | null; name: string }>;
    childrenByParent: Map<number, number[]>;
    parentById: Map<number, number | null>;
    nameById: Map<number, string>;
  };
} | null = null;

async function getCategoryHierarchyMaps() {
  if (hierarchyCache && hierarchyCache.expiresAt > Date.now()) {
    return hierarchyCache.data;
  }
  const hierarchy = await db.serviceCategory.findMany({
    select: { id: true, parentId: true, name: true },
  });
  const childrenByParent = new Map<number, number[]>();
  const parentById = new Map<number, number | null>();
  const nameById = new Map<number, string>();
  for (const item of hierarchy) {
    nameById.set(item.id, item.name);
    parentById.set(item.id, item.parentId);
    if (item.parentId !== null) {
      const children = childrenByParent.get(item.parentId) ?? [];
      children.push(item.id);
      childrenByParent.set(item.parentId, children);
    }
  }
  const data = { hierarchy, childrenByParent, parentById, nameById };
  hierarchyCache = { expiresAt: Date.now() + 60_000, data };
  return data;
}

function resolveEligibleCategoryBranch(
  selectedId: number,
  childrenByParent: Map<number, number[]>,
  parentById: Map<number, number | null>,
  nameById: Map<number, string>,
) {
  const branchIds: number[] = [];
  const collectBranch = (id: number) => {
    branchIds.push(id);
    for (const childId of childrenByParent.get(id) ?? []) collectBranch(childId);
  };
  collectBranch(selectedId);

  // If selectedId is a sub-category, professionals who selected its parent category
  // (or any ancestor below the root segment) are also eligible for this sub-category.
  const ancestorIds: number[] = [];
  let currentParentId = parentById.get(selectedId);
  while (currentParentId != null) {
    const grandParent = parentById.get(currentParentId);
    if (grandParent !== undefined && grandParent !== null) {
      ancestorIds.push(currentParentId);
    }
    currentParentId = grandParent;
  }

  const allEligibleIds = Array.from(new Set([...branchIds, ...ancestorIds]));
  const allEligibleNames = allEligibleIds
    .map((id) => nameById.get(id))
    .filter((name): name is string => Boolean(name));

  return { eligibleIds: allEligibleIds, eligibleNames: allEligibleNames };
}

async function buildSearchWhere(filter: ProfessionalDiscoveryFilter) {
  const where: Prisma.UserWhereInput = {
    role: "PROFESSIONAL",
    isActive: true,
    deleteUser: 0,
  };
  if (filter.verified === true) {
    where.isVerified = true;
  } else if (filter.verified === false) {
    where.isVerified = false;
  }

  let parentCategoryId = filter.parentCategoryId;
  if (filter.segment && !parentCategoryId) {
    const parent = await db.serviceCategory.findFirst({
      where: { segment: filter.segment, parentId: null },
      select: { id: true },
    });
    parentCategoryId = parent?.id;
  }

  if (filter.categoryId || filter.subcategoryId || parentCategoryId) {
    const parent = parentCategoryId
      ? await db.serviceCategory.findFirst({
          where: { id: parentCategoryId, parentId: null },
          select: { id: true },
        })
      : null;
    const category = filter.categoryId
      ? await db.serviceCategory.findFirst({
          where: {
            id: filter.categoryId,
            ...(parent ? { parentId: parent.id } : {}),
          },
          select: { id: true },
        })
      : null;
    const subcategory = filter.subcategoryId
      ? await db.serviceCategory.findFirst({
          where: {
            id: filter.subcategoryId,
            ...(category ? { parentId: category.id } : {}),
          },
          select: { id: true },
        })
      : null;

    if (
      (parentCategoryId && !parent) ||
      (filter.categoryId && !category) ||
      (filter.subcategoryId && !subcategory)
    ) {
      where.AND = [{ id: -1 }];
    } else {
      const selectedId = subcategory?.id ?? category?.id ?? parent?.id;
      if (!selectedId) {
        where.AND = [{ id: -1 }];
      } else {
        const { childrenByParent, parentById, nameById } = await getCategoryHierarchyMaps();
        const { eligibleIds, eligibleNames } = resolveEligibleCategoryBranch(
          selectedId,
          childrenByParent,
          parentById,
          nameById,
        );
        where.AND = [
          ...(Array.isArray(where.AND) ? where.AND : []),
          {
            OR: [
              { professionalCategoryId: { in: eligibleIds } },
              { professionalCategory: { in: eligibleNames } },
              { services: { some: { isActive: true, categoryId: { in: eligibleIds } } } },
            ],
          },
        ];
      }
    }
  } else if (filter.category) {
    const { hierarchy, childrenByParent, parentById, nameById } = await getCategoryHierarchyMaps();
    const matched = hierarchy.find(
      (c) => c.name.toLowerCase() === filter.category!.trim().toLowerCase(),
    );
    if (matched) {
      const { eligibleIds, eligibleNames } = resolveEligibleCategoryBranch(
        matched.id,
        childrenByParent,
        parentById,
        nameById,
      );
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          OR: [
            { professionalCategoryId: { in: eligibleIds } },
            { professionalCategory: { in: eligibleNames } },
            { services: { some: { isActive: true, categoryId: { in: eligibleIds } } } },
          ],
        },
      ];
    } else {
      where.professionalCategory = { equals: filter.category.trim(), mode: "insensitive" };
    }
  }

  if (filter.city?.trim()) {
    const cityTerm = filter.city.trim();
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      {
        OR: [
          { professionalCity: { contains: cityTerm, mode: "insensitive" } },
          { professionalDistrict: { contains: cityTerm, mode: "insensitive" } },
          { address: { contains: cityTerm, mode: "insensitive" } },
        ],
      },
    ];
  }

  if (filter.state?.trim()) {
    const stateTerm = filter.state.trim();
    const bounds = STATE_COORDINATE_BOUNDS[stateTerm];
    if (bounds && !filter.district?.trim()) {
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          OR: [
            { professionalState: { equals: stateTerm, mode: "insensitive" } },
            {
              AND: [
                { professionalLatitude: { gte: bounds.minLat, lte: bounds.maxLat } },
                { professionalLongitude: { gte: bounds.minLng, lte: bounds.maxLng } },
              ],
            },
          ],
        },
      ];
    } else if (filter.district?.trim()) {
      const districtTerm = filter.district.trim();
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          AND: [
            { professionalState: { equals: stateTerm, mode: "insensitive" } },
            {
              OR: [
                { professionalDistrict: { contains: districtTerm, mode: "insensitive" } },
                { professionalCity: { contains: districtTerm, mode: "insensitive" } },
              ],
            },
          ],
        },
      ];
    } else {
      where.professionalState = { equals: stateTerm, mode: "insensitive" };
    }
  } else if (filter.district?.trim()) {
    const districtTerm = filter.district.trim();
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      {
        OR: [
          { professionalDistrict: { contains: districtTerm, mode: "insensitive" } },
          { professionalCity: { contains: districtTerm, mode: "insensitive" } },
        ],
      },
    ];
  }

  if (filter.availability) {
    where.availabilityStatus = { equals: filter.availability, mode: "insensitive" };
  }

  if (typeof filter.minRating === "number" && filter.minRating > 0) {
    where.averageRating = { gte: filter.minRating };
  }

  if (filter.query?.trim()) {
    const term = filter.query.trim();
    const parts = term.split(/\s+/).filter(Boolean);
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      {
        OR: [
          { firstName: { contains: term, mode: "insensitive" } },
          { lastName: { contains: term, mode: "insensitive" } },
          ...(parts.length >= 2
            ? [
                {
                  AND: parts.map((part) => ({
                    OR: [
                      { firstName: { contains: part, mode: "insensitive" as const } },
                      { lastName: { contains: part, mode: "insensitive" as const } },
                    ],
                  })),
                },
              ]
            : []),
          { professionalCategory: { contains: term, mode: "insensitive" } },
          { professionalCity: { contains: term, mode: "insensitive" } },
          { professionalDistrict: { contains: term, mode: "insensitive" } },
          { professionalState: { contains: term, mode: "insensitive" } },
          { bio: { contains: term, mode: "insensitive" } },
          { professionalSkillsJson: { contains: term, mode: "insensitive" } },
        ],
      },
    ];
  }

  if (filter.ids !== undefined) {
    where.id = { in: filter.ids };
  }

  return where;
}

function buildOrderBy(
  filter: ProfessionalDiscoveryFilter,
): Array<{ [key: string]: "asc" | "desc" }> {
  if (filter.sort === "rating") {
    return [{ averageRating: "desc" }, { reviewCount: "desc" }, { updatedAt: "desc" }];
  }
  if (filter.sort === "most-reviewed") {
    return [{ reviewCount: "desc" }, { averageRating: "desc" }, { updatedAt: "desc" }];
  }
  if (filter.sort === "price") {
    return [{ hourlyRate: "asc" }, { averageRating: "desc" }];
  }
  return [{ isVerified: "desc" }, { averageRating: "desc" }, { reviewCount: "desc" }];
}

function parseSkills(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((skill) => typeof skill === "string")
      ? parsed
      : [];
  } catch {
    return [];
  }
}

function toPublicProfessional(
  professional: {
    id: number;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    professionalCategory: string | null;
    professionalCity: string | null;
    professionalState: string | null;
    professionalDistrict: string | null;
    hourlyRate: number | null;
    averageRating: number;
    reviewCount: number;
    availabilityStatus: string;
    isVerified: boolean;
    professionalSkillsJson: string | null;
    bio: string | null;
    professionalLatitude: number | null;
    professionalLongitude: number | null;
  },
  distanceKm: number | null,
  actualReviewStats?: { rating: number; reviewCount: number },
): ProfessionalDiscoveryResult {
  const cityPoint = getCityCoordinates(professional.professionalCity) ?? undefined;
  const basePoint =
    professional.professionalLatitude !== null && professional.professionalLongitude !== null
      ? { lat: professional.professionalLatitude, lng: professional.professionalLongitude }
      : cityPoint;
  const resolvedRating = actualReviewStats ? actualReviewStats.rating : 0;
  const resolvedReviewCount = actualReviewStats ? actualReviewStats.reviewCount : 0;
  const cityPart =
    professional.professionalDistrict?.trim() || professional.professionalCity?.trim() || "";
  const statePart = professional.professionalState?.trim() || "";
  const rawLocation = [cityPart, statePart].filter(Boolean).join(", ");
  return {
    id: String(professional.id),
    profileToken: encryptRouteToken("pro", professional.id),
    name: capitalizeWords(`${professional.firstName} ${professional.lastName}`.trim()),
    title: capitalizeWords(professional.professionalCategory ?? "Professional"),
    avatarUrl: professional.avatarUrl,
    verified: professional.isVerified,
    rating: resolvedRating,
    reviewCount: resolvedReviewCount,
    hourlyRate: professional.hourlyRate,
    location: rawLocation ? capitalizeWords(rawLocation) : null,
    approximateDistanceKm: distanceKm,
    availabilityStatus: professional.availabilityStatus,
    skills: parseSkills(professional.professionalSkillsJson).map((s) => capitalizeWords(s)),
    bio: professional.bio ? capitalizeFirst(professional.bio) : null,
    displayPoint: basePoint
      ? (createDisplayPoint(professional.id, basePoint.lat, basePoint.lng) ?? undefined)
      : undefined,
  };
}

type UserProfessionalRecord = {
  id: number;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  professionalCategory: string | null;
  professionalCity: string | null;
  professionalState: string | null;
  professionalDistrict: string | null;
  hourlyRate: number | null;
  averageRating: number;
  reviewCount: number;
  availabilityStatus: string;
  isVerified: boolean;
  professionalSkillsJson: string | null;
  bio: string | null;
  professionalLatitude: number | null;
  professionalLongitude: number | null;
};

function applyDistanceFilter(
  professionals: UserProfessionalRecord[],
  originLat: number,
  originLng: number,
  distanceKm: number,
) {
  return professionals
    .map((professional) => {
      let lat = professional.professionalLatitude;
      let lng = professional.professionalLongitude;
      if (lat === null || lng === null || Number.isNaN(lat) || Number.isNaN(lng)) {
        const cityCoord = getCityCoordinates(professional.professionalCity);
        if (cityCoord) {
          lat = cityCoord.lat;
          lng = cityCoord.lng;
        } else {
          return null;
        }
      }
      const distance = getDistanceKm(originLat, originLng, lat, lng);
      return { professional, distance };
    })
    .filter(
      (item): item is { professional: (typeof professionals)[number]; distance: number } =>
        item !== null && item.distance <= distanceKm,
    );
}

export async function searchProfessionals(filter: ProfessionalDiscoveryFilter) {
  const page = Math.max(filter.page ?? 1, 1);
  const limit = Math.min(
    Math.max(filter.limit ?? DEFAULT_RESULTS_PER_PAGE, 1),
    MAX_RESULTS_PER_PAGE,
  );
  const pageStart = (page - 1) * limit;
  const pageEnd = pageStart + limit;
  const useExactDistanceFiltering =
    typeof filter.distanceKm === "number" &&
    typeof filter.originLat === "number" &&
    typeof filter.originLng === "number";
  const useDistanceOrdering =
    filter.sort === "distance" &&
    typeof filter.originLat === "number" &&
    typeof filter.originLng === "number";

  const baseWhere = await buildSearchWhere(filter);
  if (useExactDistanceFiltering) {
    const originLat = filter.originLat!;
    const originLng = filter.originLng!;
    const distanceKm = filter.distanceKm!;
    const bbox = getDistanceBoundingBox(originLat, distanceKm);

    // Collect all known Indian cities falling within this bounding box
    const nearbyCityKeys = Object.entries(INDIAN_CITY_COORDINATES)
      .filter(([_, coord]) => {
        return (
          coord.lat >= originLat - bbox.latDelta &&
          coord.lat <= originLat + bbox.latDelta &&
          coord.lng >= originLng - bbox.lngDelta &&
          coord.lng <= originLng + bbox.lngDelta
        );
      })
      .map(([name]) => name);

    const cityFilters = nearbyCityKeys.flatMap((cityName) => {
      const spaced = cityName.replace(/^(new|navi|greater|south|north|east|west)(.+)$/i, "$1 $2");
      return spaced !== cityName
        ? [
            { professionalCity: { contains: cityName, mode: "insensitive" as const } },
            { professionalCity: { contains: spaced, mode: "insensitive" as const } },
          ]
        : [{ professionalCity: { contains: cityName, mode: "insensitive" as const } }];
    });

    baseWhere.AND = [
      ...(Array.isArray(baseWhere.AND) ? baseWhere.AND : []),
      {
        OR: [
          {
            AND: [
              { professionalLatitude: { gte: originLat - bbox.latDelta, lte: originLat + bbox.latDelta } },
              { professionalLongitude: { gte: originLng - bbox.lngDelta, lte: originLng + bbox.lngDelta } },
            ],
          },
          ...(cityFilters.length > 0
            ? [
                {
                  AND: [{ professionalLatitude: null }, { OR: cityFilters }],
                },
              ]
            : []),
        ],
      },
    ];
  }

  const candidateTake =
    useExactDistanceFiltering || useDistanceOrdering ? 1000 : limit + 1;
  const candidateSkip = useExactDistanceFiltering || useDistanceOrdering ? 0 : pageStart;

  const candidateUsersQuery = {
    where: baseWhere,
    orderBy: buildOrderBy(filter),
    skip: candidateSkip,
    take: candidateTake,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      avatarUrl: true,
      professionalCategory: true,
      professionalCity: true,
      professionalState: true,
      professionalDistrict: true,
      hourlyRate: true,
      averageRating: true,
      reviewCount: true,
      availabilityStatus: true,
      isVerified: true,
      professionalSkillsJson: true,
      bio: true,
      professionalLatitude: true,
      professionalLongitude: true,
    },
  } as const;

  const needTotalCount = !useExactDistanceFiltering && !useDistanceOrdering;
  const [professionals, countedTotal, cityFacetRows] = await Promise.all([
    db.user.findMany(candidateUsersQuery) as Promise<UserProfessionalRecord[]>,
    needTotalCount ? db.user.count({ where: baseWhere }) : Promise.resolve(0),
    db.user.findMany({
      where: {
        role: "PROFESSIONAL",
        isActive: true,
        deleteUser: 0,
        ...(filter.state?.trim()
          ? { professionalState: { equals: filter.state.trim(), mode: "insensitive" } }
          : {}),
      },
      select: {
        professionalDistrict: true,
        professionalCity: true,
      },
    }),
  ]);

  let distanceFilteredResults: Array<{
    professional: UserProfessionalRecord;
    distance: number;
  }> | null = null;
  let sortedByDistanceResults: Array<{
    professional: UserProfessionalRecord;
    distance: number;
  }> | null = null;
  let pagedProfessionals: UserProfessionalRecord[] = professionals;

  if (useExactDistanceFiltering) {
    distanceFilteredResults = applyDistanceFilter(
      professionals,
      filter.originLat!,
      filter.originLng!,
      filter.distanceKm!,
    );

    if (useDistanceOrdering) {
      distanceFilteredResults.sort((a, b) => a.distance - b.distance);
    }

    pagedProfessionals = distanceFilteredResults
      .slice(pageStart, pageEnd)
      .map((item) => item.professional);
  } else if (useDistanceOrdering) {
    sortedByDistanceResults = professionals
      .map((professional) => {
        let lat = professional.professionalLatitude;
        let lng = professional.professionalLongitude;
        if (lat === null || lng === null || Number.isNaN(lat) || Number.isNaN(lng)) {
          const cityCoord = getCityCoordinates(professional.professionalCity);
          if (cityCoord) {
            lat = cityCoord.lat;
            lng = cityCoord.lng;
          } else {
            return { professional, distance: Number.POSITIVE_INFINITY };
          }
        }
        return {
          professional,
          distance: getDistanceKm(filter.originLat!, filter.originLng!, lat, lng),
        };
      })
      .sort((a, b) => a.distance - b.distance);

    pagedProfessionals = sortedByDistanceResults
      .slice(pageStart, pageEnd)
      .map((item) => item.professional);
  } else {
    pagedProfessionals = professionals.slice(0, limit);
  }

  const proIds = pagedProfessionals.map((p) => p.id);
  const reviewAggs = proIds.length
    ? await db.projectReview.groupBy({
        by: ["professionalId"],
        where: { professionalId: { in: proIds }, rating: { not: null } },
        _avg: { rating: true },
        _count: { _all: true },
      })
    : [];
  const reviewStatsByProId = new Map(
    reviewAggs.map((row) => [
      row.professionalId,
      {
        rating: Number((row._avg.rating ?? 0).toFixed(1)),
        reviewCount: row._count._all,
      },
    ]),
  );

  const results = pagedProfessionals.map((professional) => {
    const distance =
      distanceFilteredResults?.find((item) => item.professional.id === professional.id)?.distance ??
      sortedByDistanceResults?.find((item) => item.professional.id === professional.id)?.distance ??
      null;
    return toPublicProfessional(
      professional,
      typeof distance === "number" && Number.isFinite(distance) ? distance : null,
      reviewStatsByProId.get(professional.id),
    );
  });

  const total = useExactDistanceFiltering
    ? (distanceFilteredResults?.length ?? 0)
    : useDistanceOrdering
      ? (sortedByDistanceResults?.length ?? 0)
      : countedTotal;
  const hasMore =
    useExactDistanceFiltering || useDistanceOrdering
      ? total > pageEnd
      : professionals.length > limit;

  const cityCounts = new Map<string, number>();
  for (const row of cityFacetRows) {
    const cityName = (row.professionalDistrict?.trim() || row.professionalCity?.trim() || "").trim();
    if (!cityName) continue;
    const key = capitalizeWords(cityName);
    cityCounts.set(key, (cityCounts.get(key) ?? 0) + 1);
  }
  const cityFacets = Array.from(cityCounts.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value));

  return {
    professionals: results,
    total,
    page,
    limit,
    hasMore,
    facets: { cities: cityFacets, categories: [] },
  };
}
