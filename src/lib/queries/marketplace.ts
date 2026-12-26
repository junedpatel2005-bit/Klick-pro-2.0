import "server-only";
import { db } from "@/lib/db";
import { approximateAddress, createDisplayPoint } from "@/lib/geo";
import { encryptRouteToken } from "@/lib/secure-link";
import { getServiceSegmentLabel } from "@/lib/service-segments";
import { capitalizeFirst, capitalizeWords } from "@/lib/utils";
import type {
  MarketplaceCategory,
  MarketplaceJob,
  MarketplaceProfessional,
  DetailedProfessional,
  PublicProfessionalProfile,
  ProfessionalService,
  PublicReviewItem,
  PublicClientProfile,
  PublicClientJobItem,
} from "@/lib/types/marketplace";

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

function parseJsonArray(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((item) => typeof item === "string") ? parsed : [];
  } catch {
    return [];
  }
}

function toProfessional(professional: {
  id: number;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  professionalCategory: string | null;
  professionalCity: string | null;
  professionalState?: string | null;
  hourlyRate: number | null;
  averageRating: number;
  reviewCount: number;
  availabilityStatus: string;
  isVerified: boolean;
  professionalSkillsJson: string | null;
  bio: string | null;
}): MarketplaceProfessional {
  const locParts = [professional.professionalCity, professional.professionalState].filter(Boolean);
  return {
    id: String(professional.id),
    profileToken: encryptRouteToken("pro", professional.id),
    name: capitalizeWords(`${professional.firstName} ${professional.lastName}`.trim()),
    title: capitalizeWords(professional.professionalCategory ?? "Professional"),
    avatar: professional.avatarUrl,
    rating: professional.averageRating,
    reviews: professional.reviewCount,
    hourlyRate: professional.hourlyRate,
    location: locParts.length > 0
      ? capitalizeWords(locParts.join(", "))
      : professional.professionalCity
        ? capitalizeWords(professional.professionalCity)
        : null,
    availability: professional.availabilityStatus,
    verified: professional.isVerified,
    skills: parseSkills(professional.professionalSkillsJson).map((s) => capitalizeWords(s)),
    bio: professional.bio ? capitalizeFirst(professional.bio) : null,
  };
}

function toDetailedProfessional(
  professional: {
    id: number;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    avatarUrl: string | null;
    industry: string | null;
    teamSize: string | null;
    bio: string | null;
    address: string | null;
    professionalCategory: string | null;
    professionalCity: string | null;
    professionalState: string | null;
    professionalDistrict: string | null;
    professionalSkillsJson: string | null;
    experienceYears: number | null;
    hourlyRate: number | null;
    fixedRate: number | null;
    portfolioUrl: string | null;
    workPhotosJson: string | null;
    certificationsJson: string | null;
    tradeLicenseUrl: string | null;
    serviceArea: string | null;
    workMode: string;
    serviceRadiusKm: number | null;
    averageRating: number;
    reviewCount: number;
    isVerified: boolean;
    availabilityStatus: string;
    professionalLatitude: number | null;
    professionalLongitude: number | null;
    isActive: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    verification: {
      status: string | null;
      governmentIdUrl: string | null;
      licenseUrl: string | null;
      insuranceUrl: string | null;
      selfieUrl: string | null;
    } | null;
    services: {
      id: number;
      name: string;
      description: string;
      price: number | null;
      imageUrl: string | null;
      isActive: boolean;
    }[];
  },
  reviewsList: PublicReviewItem[] = [],
  derivedIndustry: string | null = null,
): DetailedProfessional {
  const base = toProfessional({
    id: professional.id,
    firstName: professional.firstName,
    lastName: professional.lastName,
    avatarUrl: professional.avatarUrl,
    professionalCategory: professional.professionalCategory,
    professionalCity: professional.professionalCity,
    professionalState: professional.professionalState,
    hourlyRate: professional.hourlyRate,
    averageRating: professional.averageRating,
    reviewCount: professional.reviewCount,
    availabilityStatus: professional.availabilityStatus,
    isVerified: professional.isVerified,
    professionalSkillsJson: professional.professionalSkillsJson,
    bio: professional.bio,
  });

  const resolvedServiceArea =
    professional.serviceArea?.trim() ||
    [professional.professionalCity, professional.professionalState]
      .filter(Boolean)
      .map((part) => capitalizeWords(part))
      .join(", ") ||
    null;

  const resolvedIndustry =
    derivedIndustry ||
    (professional.industry?.trim() ? capitalizeWords(professional.industry) : null);

  return {
    ...base,
    reviewsList,
    firstName: professional.firstName,
    lastName: professional.lastName,
    email: professional.email,
    phone: professional.phone,
    industry: resolvedIndustry,
    teamSize: professional.teamSize,
    address: professional.address,
    professionalCity: professional.professionalCity,
    professionalDistrict: professional.professionalDistrict,
    professionalState: professional.professionalState,
    experienceYears: professional.experienceYears,
    fixedRate: professional.fixedRate,
    portfolioUrl: professional.portfolioUrl,
    workPhotos: parseJsonArray(professional.workPhotosJson),
    certifications: parseJsonArray(professional.certificationsJson),
    tradeLicenseUrl: professional.tradeLicenseUrl,
    serviceArea: resolvedServiceArea,
    workMode: professional.workMode,
    serviceRadiusKm: professional.serviceRadiusKm,
    professionalLatitude: professional.professionalLatitude,
    professionalLongitude: professional.professionalLongitude,
    displayPoint:
      professional.professionalLatitude !== null && professional.professionalLongitude !== null
        ? (createDisplayPoint(
            professional.id,
            professional.professionalLatitude,
            professional.professionalLongitude,
          ) ?? undefined)
        : undefined,
    isActive: professional.isActive,
    lastLoginAt: professional.lastLoginAt?.toISOString() ?? null,
    createdAt: professional.createdAt.toISOString(),
    updatedAt: professional.updatedAt.toISOString(),
    verificationStatus: professional.verification?.status ?? null,
    governmentIdUrl: professional.verification?.governmentIdUrl ?? null,
    licenseUrl: professional.verification?.licenseUrl ?? null,
    insuranceUrl: professional.verification?.insuranceUrl ?? null,
    selfieUrl: professional.verification?.selfieUrl ?? null,
    services: professional.services.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      price: s.price,
      imageUrl: s.imageUrl,
      isActive: s.isActive,
    })),
  };
}

export async function listCategories(): Promise<MarketplaceCategory[]> {
  const [categories, professionals] = await Promise.all([
    db.serviceCategory.findMany({
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        iconName: true,
        segment: true,
        parentId: true,
      },
      orderBy: [{ segment: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    }),
    db.user.findMany({
      where: {
        role: "PROFESSIONAL",
        isActive: true,
        deleteUser: 0,
      },
      select: {
        id: true,
        professionalCategory: true,
        professionalCategoryId: true,
        services: { where: { isActive: true }, select: { categoryId: true } },
      },
    }),
  ]);
  const categoryByName = new Map<string, number>();
  const childrenByParent = new Map<number, number[]>();
  const parentById = new Map<number, number | null>();
  for (const category of categories) {
    categoryByName.set(category.name.toLowerCase(), category.id);
    parentById.set(category.id, category.parentId);
    if (category.parentId === null) continue;
    const children = childrenByParent.get(category.parentId) ?? [];
    children.push(category.id);
    childrenByParent.set(category.parentId, children);
  }
  const categoryIdsForBranch = (categoryId: number) => {
    const ids = [categoryId];
    for (const childId of childrenByParent.get(categoryId) ?? []) {
      ids.push(...categoryIdsForBranch(childId));
    }
    return ids;
  };
  const counts = new Map<number, number>();
  for (const category of categories) {
    const branchIds = new Set(categoryIdsForBranch(category.id));
    const count = professionals.filter((professional) => {
      const catId =
        professional.professionalCategoryId ??
        (professional.professionalCategory
          ? categoryByName.get(professional.professionalCategory.toLowerCase())
          : null);
      return (
        (catId !== null && catId !== undefined && branchIds.has(catId)) ||
        professional.services.some((service) => branchIds.has(service.categoryId))
      );
    }).length;
    counts.set(category.id, count);
  }
  return categories.map((category) => ({
    ...category,
    professionalCount: counts.get(category.id) ?? 0,
  }));
}

export async function listProfessionals(): Promise<MarketplaceProfessional[]> {
  const professionals = await db.user.findMany({
    where: { role: "PROFESSIONAL", isActive: true, deleteUser: 0 },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      avatarUrl: true,
      professionalCategory: true,
      professionalCity: true,
      hourlyRate: true,
      averageRating: true,
      reviewCount: true,
      availabilityStatus: true,
      isVerified: true,
      professionalSkillsJson: true,
      bio: true,
    },
    orderBy: [{ isVerified: "desc" }, { averageRating: "desc" }],
    take: 50,
  });
  return professionals.map(toProfessional);
}

export async function listOpenJobs(): Promise<MarketplaceJob[]> {
  const startOfTodayUtc = new Date();
  startOfTodayUtc.setUTCHours(0, 0, 0, 0);

  const [runningJobs, acceptedRequests, pendingDirectHires] = await Promise.all([
    db.projectTracking.findMany({
      where: { status: { notIn: ["COMPLETED", "CLOSED", "CANCELLED"] } },
      select: { jobId: true },
    }),
    db.projectRequest.findMany({
      where: { status: "ACCEPTED" },
      select: { jobId: true },
    }),
    db.projectRequest.findMany({
      where: { origin: "CLIENT_HIRE", status: "PENDING" },
      select: { jobId: true },
    }),
  ]);
  const hiddenJobIds = new Set([
    ...runningJobs.map((project) => project.jobId),
    ...acceptedRequests.map((request) => request.jobId),
    ...pendingDirectHires.map((request) => request.jobId),
  ]);

  const jobs = await db.clientJob.findMany({
    where: {
      status: "OPEN",
      user: { isActive: true, deleteUser: 0 },
      AND: [
        { OR: [{ jobDate: null }, { jobDate: { lte: new Date() } }] },
        { OR: [{ deadline: null }, { deadline: { gte: startOfTodayUtc } }] },
      ],
      id: { notIn: [...hiddenJobIds] },
    },
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      budgetMin: true,
      budgetMax: true,
      urgency: true,
      workMode: true,
      locationLabel: true,
      locationAddress: true,
      locationState: true,
      locationDistrict: true,
      locationLat: true,
      locationLng: true,
      jobDate: true,
      deadline: true,
      timingType: true,
      hourlyRate: true,
      totalJobHours: true,
      createdAt: true,
      user: { select: { firstName: true, lastName: true, avatarUrl: true, averageRating: true } },
      attachments: {
        select: { id: true, fileName: true, fileType: true, fileSize: true, previewUrl: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const validJobs = jobs.filter(
    (job): job is typeof job & { title: string; description: string; category: string } =>
      Boolean(job.title && job.description && job.category),
  );
  const proposalCounts = validJobs.length
    ? await db.projectRequest.groupBy({
        by: ["jobId"],
        where: {
          jobId: { in: validJobs.map((j) => j.id) },
          origin: "PROFESSIONAL_PROPOSAL",
          status: { in: ["PENDING", "ACCEPTED"] },
        },
        _count: { _all: true },
      })
    : [];
  const proposalCountMap = new Map(proposalCounts.map((p) => [p.jobId, p._count._all]));

  return validJobs.map((job) => {
    const displayPoint =
      job.locationLat !== null && job.locationLng !== null
        ? createDisplayPoint(job.id, job.locationLat, job.locationLng)
        : null;
    return {
      id: job.id,
      jobToken: encryptRouteToken("job", job.id),
      title: capitalizeWords(job.title),
      description: capitalizeFirst(job.description),
      category: capitalizeWords(job.category),
      budgetMin: job.budgetMin,
      budgetMax: job.budgetMax,
      urgency: job.urgency,
      workMode: job.workMode,
      location: job.locationLabel ? capitalizeWords(job.locationLabel) : null,
      locationAddress: job.locationAddress ? capitalizeWords(approximateAddress(job.locationAddress)) : null,
      locationState: job.locationState ? capitalizeWords(job.locationState) : null,
      locationDistrict: job.locationDistrict ? capitalizeWords(job.locationDistrict) : null,
      locationLat: displayPoint?.lat ?? null,
      locationLng: displayPoint?.lng ?? null,
      jobDate: job.jobDate?.toISOString() ?? null,
      deadline: job.deadline?.toISOString() ?? null,
      timingType: job.timingType as "FIXED" | "HOURLY",
      hourlyRate: job.hourlyRate,
      totalJobHours: job.totalJobHours,
      createdAt: job.createdAt.toISOString(),
      status: "OPEN" as const,
      proposalCount: proposalCountMap.get(job.id) ?? 0,
      client: {
        name: capitalizeWords(`${job.user.firstName} ${job.user.lastName}`.trim()),
        avatar: job.user.avatarUrl,
        rating: job.user.averageRating,
      },
      attachments: job.attachments,
    };
  });
}

export async function getProfessional(id: number): Promise<MarketplaceProfessional | null> {
  const professional = await db.user.findFirst({
    where: { id, role: "PROFESSIONAL", isActive: true, deleteUser: 0 },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      avatarUrl: true,
      professionalCategory: true,
      professionalCity: true,
      hourlyRate: true,
      averageRating: true,
      reviewCount: true,
      availabilityStatus: true,
      isVerified: true,
      professionalSkillsJson: true,
      bio: true,
    },
  });
  return professional ? toProfessional(professional) : null;
}

export async function getDetailedProfessional(id: number): Promise<DetailedProfessional | null> {
  const professional = await db.user.findFirst({
    where: { id, role: "PROFESSIONAL", isActive: true, deleteUser: 0 },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      avatarUrl: true,
      industry: true,
      teamSize: true,
      bio: true,
      address: true,
      professionalCategory: true,
      professionalCity: true,
      professionalState: true,
      professionalDistrict: true,
      professionalCategoryRecord: {
        select: {
          segment: true,
        },
      },
      professionalSkillsJson: true,
      experienceYears: true,
      hourlyRate: true,
      fixedRate: true,
      portfolioUrl: true,
      workPhotosJson: true,
      certificationsJson: true,
      tradeLicenseUrl: true,
      serviceArea: true,
      workMode: true,
      serviceRadiusKm: true,
      averageRating: true,
      reviewCount: true,
      isVerified: true,
      availabilityStatus: true,
      professionalLatitude: true,
      professionalLongitude: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
      verification: {
        select: {
          status: true,
          governmentIdUrl: true,
          licenseUrl: true,
          insuranceUrl: true,
          selfieUrl: true,
        },
      },
      services: {
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          imageUrl: true,
          isActive: true,
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!professional) return null;

  const reviews = await db.projectReview.findMany({
    where: { professionalId: id, rating: { not: null } },
    select: {
      id: true,
      trackingId: true,
      clientId: true,
      rating: true,
      comment: true,
      clientReviewedAt: true,
      createdAt: true,
      professionalResponse: true,
    },
    orderBy: [{ clientReviewedAt: "desc" }, { createdAt: "desc" }],
    take: 50,
  });

  const trackingIds = [...new Set(reviews.map((r) => r.trackingId))];
  const clientIds = [...new Set(reviews.map((r) => r.clientId))];

  const [trackings, clients] = await Promise.all([
    db.projectTracking.findMany({
      where: { id: { in: trackingIds } },
      select: {
        id: true,
        job: { select: { title: true, category: true } },
      },
    }),
    db.user.findMany({
      where: { id: { in: clientIds }, deleteUser: 0 },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        avatarUrl: true,
      },
    }),
  ]);

  const trackingMap = new Map(trackings.map((t) => [t.id, t]));
  const clientMap = new Map(clients.map((c) => [c.id, c]));

  const reviewsList: PublicReviewItem[] = reviews.map((r) => {
    const t = trackingMap.get(r.trackingId);
    const c = clientMap.get(r.clientId);
    return {
      id: r.id,
      rating: r.rating ?? 0,
      comment: r.comment ? capitalizeFirst(r.comment) : null,
      createdAt: (r.clientReviewedAt ?? r.createdAt).toISOString(),
      professionalResponse: r.professionalResponse ? capitalizeFirst(r.professionalResponse) : null,
      projectTitle: t?.job?.title ? capitalizeWords(t.job.title) : null,
      reviewerName: c
        ? capitalizeWords(`${c.firstName} ${c.lastName?.[0] ?? ""}.`.trim())
        : "Verified Client",
      reviewerAvatar: c?.avatarUrl ?? null,
      reviewerCategory: t?.job?.category ? capitalizeWords(t.job.category) : null,
    };
  });

  const reviewAgg = await db.projectReview.aggregate({
    where: { professionalId: id, rating: { not: null } },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const actualReviewCount = reviewAgg._count._all;
  const actualAvgRating =
    actualReviewCount > 0 ? Number((reviewAgg._avg.rating ?? 0).toFixed(1)) : 0;

  let derivedIndustry = getServiceSegmentLabel(professional.professionalCategoryRecord?.segment);
  if (!derivedIndustry && !professional.industry && professional.professionalCategory) {
    const matchedCat = await db.serviceCategory.findFirst({
      where: { name: { equals: professional.professionalCategory, mode: "insensitive" } },
      select: { segment: true },
    });
    derivedIndustry = getServiceSegmentLabel(matchedCat?.segment);
  }

  return toDetailedProfessional(
    {
      ...professional,
      averageRating: actualAvgRating,
      reviewCount: actualReviewCount,
    },
    reviewsList,
    derivedIndustry,
  );
}

/**
 * Public marketplace profiles must never include contact details, verification documents,
 * exact coordinates, or security/account-activity fields.
 */
export async function getPublicProfessionalProfile(
  id: number,
): Promise<PublicProfessionalProfile | null> {
  const professional = await getDetailedProfessional(id);
  if (!professional) return null;
  const {
    email: _email,
    phone: _phone,
    address: _address,
    professionalLatitude: _professionalLatitude,
    professionalLongitude: _professionalLongitude,
    lastLoginAt: _lastLoginAt,
    governmentIdUrl: _governmentIdUrl,
    licenseUrl: _licenseUrl,
    insuranceUrl: _insuranceUrl,
    selfieUrl: _selfieUrl,
    ...publicProfile
  } = professional;
  return publicProfile;
}

export async function getOpenJob(
  id: number,
  viewer?: { userId?: number | null; role?: string | null } | null,
): Promise<MarketplaceJob | null> {
  const [anyProject, acceptedRequest] = await Promise.all([
    db.projectTracking.findFirst({
      where: { jobId: id, status: { notIn: ["CANCELLED"] } },
      select: { id: true, status: true },
    }),
    db.projectRequest.findFirst({
      where: { jobId: id, status: "ACCEPTED" },
      select: { id: true },
    }),
  ]);

  const startOfTodayUtc = new Date();
  startOfTodayUtc.setUTCHours(0, 0, 0, 0);

  const rawJob = await db.clientJob.findFirst({
    where: {
      id,
      user: { isActive: true, deleteUser: 0 },
    },
    select: {
      id: true,
      status: true,
      title: true,
      description: true,
      category: true,
      budgetMin: true,
      budgetMax: true,
      urgency: true,
      workMode: true,
      locationLabel: true,
      locationAddress: true,
      locationState: true,
      locationDistrict: true,
      locationLat: true,
      locationLng: true,
      jobDate: true,
      deadline: true,
      timingType: true,
      hourlyRate: true,
      totalJobHours: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          avatarUrl: true,
          averageRating: true,
          reviewCount: true,
        },
      },
      attachments: {
        select: { id: true, fileName: true, fileType: true, fileSize: true, previewUrl: true },
      },
      milestones: {
        select: {
          id: true,
          title: true,
          description: true,
          percentage: true,
          amount: true,
          sortOrder: true,
          validityDays: true,
        },
        orderBy: { sortOrder: "asc" },
      },
    },
  });
  if (!rawJob || !rawJob.title || !rawJob.description || !rawJob.category) return null;

  const isBeforeJobDate = rawJob.jobDate != null && rawJob.jobDate > new Date();
  const isExpiredDeadline = rawJob.deadline != null && rawJob.deadline < startOfTodayUtc;
  const hasAwardedProject = Boolean(anyProject || acceptedRequest);
  const isOpenEligible =
    rawJob.status === "OPEN" && !hasAwardedProject && !isBeforeJobDate && !isExpiredDeadline;

  if (!isOpenEligible) {
    // Closed/assigned jobs are hidden from general search/public visitors, but
    // professionals who already applied or received a hire offer can still view
    // the job and their submitted proposal with a clear "No Longer Available" notice.
    if (viewer?.role !== "PROFESSIONAL" || !viewer.userId || rawJob.status === "DRAFT") {
      return null;
    }
    const existingApplicantRequest = await db.projectRequest.findFirst({
      where: { jobId: rawJob.id, professionalId: viewer.userId },
      select: { id: true },
    });
    if (!existingApplicantRequest) {
      return null;
    }
  }
  const job = {
    ...rawJob,
    title: rawJob.title,
    description: rawJob.description,
    category: rawJob.category,
  };

  const [proposalCount, matchedCat] = await Promise.all([
    db.projectRequest.count({
      where: {
        jobId: job.id,
        origin: "PROFESSIONAL_PROPOSAL",
        status: { in: ["PENDING", "ACCEPTED"] },
      },
    }),
    db.serviceCategory.findFirst({
      where: { name: { equals: job.category, mode: "insensitive" } },
      select: { name: true, segment: true, parent: { select: { name: true, parentId: true } } },
    }),
  ]);

  const clientReviews = await db.projectReview.findMany({
    where: { clientId: job.user.id, professionalRating: { not: null } },
    select: {
      id: true,
      trackingId: true,
      professionalId: true,
      professionalRating: true,
      professionalComment: true,
      professionalReviewedAt: true,
      createdAt: true,
    },
    orderBy: [{ professionalReviewedAt: "desc" }, { createdAt: "desc" }],
    take: 20,
  });

  const clientTrackingIds = [...new Set(clientReviews.map((r) => r.trackingId))];
  const proIds = [...new Set(clientReviews.map((r) => r.professionalId))];

  const [clientTrackings, pros] = await Promise.all([
    db.projectTracking.findMany({
      where: { id: { in: clientTrackingIds } },
      select: {
        id: true,
        job: { select: { title: true, category: true } },
      },
    }),
    db.user.findMany({
      where: { id: { in: proIds } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        avatarUrl: true,
        professionalCategory: true,
      },
    }),
  ]);

  const clientTrackingMap = new Map(clientTrackings.map((t) => [t.id, t]));
  const proMap = new Map(pros.map((p) => [p.id, p]));

  const clientReviewsList: PublicReviewItem[] = clientReviews.map((r) => {
    const t = clientTrackingMap.get(r.trackingId);
    const p = proMap.get(r.professionalId);
    return {
      id: r.id,
      rating: r.professionalRating ?? 0,
      comment: r.professionalComment ? capitalizeFirst(r.professionalComment) : null,
      createdAt: (r.professionalReviewedAt ?? r.createdAt).toISOString(),
      reviewerName: p ? capitalizeWords(`${p.firstName} ${p.lastName}`.trim()) : "Professional",
      reviewerAvatar: p?.avatarUrl ?? null,
      projectTitle: t?.job?.title ? capitalizeWords(t.job.title) : null,
      reviewerCategory: p?.professionalCategory ? capitalizeWords(p.professionalCategory) : null,
    };
  });

  const resolvedClientRating =
    clientReviewsList.length > 0
      ? Number(
          (
            clientReviewsList.reduce((acc, r) => acc + r.rating, 0) / clientReviewsList.length
          ).toFixed(1),
        )
      : job.user.averageRating;
  const resolvedClientReviewCount =
    clientReviewsList.length > 0 ? clientReviewsList.length : job.user.reviewCount;

  const displayPoint =
    job.locationLat !== null && job.locationLng !== null
      ? createDisplayPoint(job.id, job.locationLat, job.locationLng)
      : null;
  const mainCategoryName =
    matchedCat?.parent && matchedCat.parent.parentId !== null
      ? capitalizeWords(matchedCat.parent.name)
      : null;
  return {
    id: job.id,
    jobToken: encryptRouteToken("job", job.id),
    title: capitalizeWords(job.title),
    description: capitalizeFirst(job.description),
    category: capitalizeWords(job.category),
    mainCategory: mainCategoryName,
    categorySegment: matchedCat?.segment ?? null,
    budgetMin: job.budgetMin,
    budgetMax: job.budgetMax,
    urgency: job.urgency,
    workMode: job.workMode,
    location: job.locationLabel ? capitalizeWords(job.locationLabel) : null,
    locationAddress: job.locationAddress ? capitalizeWords(approximateAddress(job.locationAddress)) : null,
    locationState: job.locationState ? capitalizeWords(job.locationState) : null,
    locationDistrict: job.locationDistrict ? capitalizeWords(job.locationDistrict) : null,
    locationLat: displayPoint?.lat ?? null,
    locationLng: displayPoint?.lng ?? null,
    jobDate: job.jobDate?.toISOString() ?? null,
    deadline: job.deadline?.toISOString() ?? null,
    timingType: job.timingType as "FIXED" | "HOURLY",
    hourlyRate: job.hourlyRate,
    totalJobHours: job.totalJobHours,
    createdAt: job.createdAt.toISOString(),
    status: (job.status as "OPEN" | "CLOSED" | "DRAFT") ?? "OPEN",
    isNoLongerAvailable: !isOpenEligible,
    noLongerAvailableReason: !isOpenEligible
      ? hasAwardedProject
        ? "Another professional's proposal has been accepted for this job."
        : isExpiredDeadline
          ? "The deadline for this job has expired."
          : "This job is no longer available."
      : null,
    proposalCount,
    client: {
      id: job.user.id,
      profileToken: encryptRouteToken("client", job.user.id),
      name: capitalizeWords(`${job.user.firstName} ${job.user.lastName}`.trim()),
      avatar: job.user.avatarUrl,
      rating: resolvedClientRating,
      reviewCount: resolvedClientReviewCount,
      reviewsList: clientReviewsList,
    },
    attachments: job.attachments,
    milestones: job.milestones.map((m) => ({
      ...m,
      title: capitalizeWords(m.title),
      description: m.description ? capitalizeFirst(m.description) : null,
    })),
  };
}

/**
 * Public client profile query.
 * Exposes only safe information (name, avatar, industry/team details, member since, rating,
 * professional feedback reviews, total jobs count, completed project count, and open jobs).
 * Contact information (email, phone, exact address) is strictly excluded.
 */
export async function getPublicClientProfile(id: number): Promise<PublicClientProfile | null> {
  const user = await db.user.findFirst({
    where: { id, deleteUser: 0 },
    select: {
      id: true,
      role: true,
      firstName: true,
      lastName: true,
      avatarUrl: true,
      averageRating: true,
      reviewCount: true,
      isVerified: true,
      createdAt: true,
      industry: true,
      teamSize: true,
      address: true,
      clientProfiles: {
        select: {
          fullName: true,
          industry: true,
          teamSize: true,
          address: true,
          profilePhotoUrl: true,
        },
      },
    },
  });

  if (!user) return null;
  // If user is exclusively a PROFESSIONAL without client profile or jobs, they shouldn't show as a client
  if (user.role === "PROFESSIONAL" && !user.clientProfiles) {
    const jobCount = await db.clientJob.count({ where: { userId: id } });
    if (jobCount === 0) return null;
  }

  const [totalJobsPosted, completedProjectsCount, openJobsRaw, clientReviews] = await Promise.all([
    db.clientJob.count({
      where: { userId: id },
    }),
    db.projectTracking.count({
      where: {
        clientId: id,
        status: "COMPLETED",
      },
    }),
    db.clientJob.findMany({
      where: {
        userId: id,
        status: "OPEN",
        AND: [
          { OR: [{ jobDate: null }, { jobDate: { lte: new Date() } }] },
          { OR: [{ deadline: null }, { deadline: { gte: new Date() } }] },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        title: true,
        category: true,
        budgetMin: true,
        budgetMax: true,
        timingType: true,
        hourlyRate: true,
        locationLabel: true,
        workMode: true,
        urgency: true,
        createdAt: true,
      },
    }),
    db.projectReview.findMany({
      where: {
        clientId: id,
        professionalRating: { not: null },
      },
      orderBy: { professionalReviewedAt: "desc" },
      take: 20,
      select: {
        id: true,
        trackingId: true,
        professionalId: true,
        professionalRating: true,
        professionalComment: true,
        professionalReviewedAt: true,
        createdAt: true,
      },
    }),
  ]);

  const clientTrackingIds = [...new Set(clientReviews.map((r) => r.trackingId))];
  const proIds = [...new Set(clientReviews.map((r) => r.professionalId))];

  const [clientTrackings, pros] = await Promise.all([
    clientTrackingIds.length > 0
      ? db.projectTracking.findMany({
          where: { id: { in: clientTrackingIds } },
          select: {
            id: true,
            job: { select: { title: true, category: true } },
          },
        })
      : [],
    proIds.length > 0
      ? db.user.findMany({
          where: { id: { in: proIds } },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
            professionalCategory: true,
          },
        })
      : [],
  ]);

  const clientTrackingMap = new Map(clientTrackings.map((t) => [t.id, t]));
  const proMap = new Map(pros.map((p) => [p.id, p]));

  const reviewsList: PublicReviewItem[] = clientReviews.map((r) => {
    const t = clientTrackingMap.get(r.trackingId);
    const p = proMap.get(r.professionalId);
    return {
      id: r.id,
      rating: r.professionalRating ?? 0,
      comment: r.professionalComment ? capitalizeFirst(r.professionalComment) : null,
      createdAt: (r.professionalReviewedAt ?? r.createdAt).toISOString(),
      reviewerName: p ? capitalizeWords(`${p.firstName} ${p.lastName}`.trim()) : "Professional",
      reviewerAvatar: p?.avatarUrl ?? null,
      projectTitle: t?.job?.title ? capitalizeWords(t.job.title) : null,
      reviewerCategory: p?.professionalCategory ? capitalizeWords(p.professionalCategory) : null,
    };
  });

  const openJobs: PublicClientJobItem[] = openJobsRaw.map((job) => ({
    id: job.id,
    jobToken: encryptRouteToken("job", job.id),
    title: capitalizeWords(job.title ?? "Untitled Job"),
    category: capitalizeWords(job.category ?? "General"),
    budgetMin: job.budgetMin,
    budgetMax: job.budgetMax,
    timingType: job.timingType as "FIXED" | "HOURLY",
    hourlyRate: job.hourlyRate,
    location: job.locationLabel ? capitalizeWords(job.locationLabel) : null,
    workMode: job.workMode,
    urgency: job.urgency,
    createdAt: job.createdAt.toISOString(),
  }));

  const rawAddress = user.clientProfiles?.address || user.address || null;
  const location = rawAddress ? capitalizeWords(approximateAddress(rawAddress)) : null;
  const fullName = capitalizeWords(
    user.clientProfiles?.fullName?.trim() || `${user.firstName} ${user.lastName}`.trim(),
  );
  const avatar = user.avatarUrl || user.clientProfiles?.profilePhotoUrl || null;
  const rawIndustry = user.clientProfiles?.industry || user.industry || null;
  const industry = rawIndustry ? capitalizeWords(rawIndustry) : null;
  const teamSize = user.clientProfiles?.teamSize || user.teamSize || null;

  const rating =
    reviewsList.length > 0
      ? reviewsList.reduce((acc, r) => acc + r.rating, 0) / reviewsList.length
      : user.averageRating;
  const reviewCount = reviewsList.length > 0 ? reviewsList.length : user.reviewCount;

  return {
    id: user.id,
    profileToken: encryptRouteToken("client", user.id),
    name: fullName,
    firstName: capitalizeWords(user.firstName),
    lastName: capitalizeWords(user.lastName),
    avatar,
    rating,
    reviewCount,
    verified: user.isVerified,
    memberSince: user.createdAt.toISOString(),
    industry,
    teamSize,
    location,
    totalJobsPosted,
    completedProjectsCount,
    openJobsCount: openJobs.length,
    openJobs,
    reviewsList,
  };
}
