import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/admin-auth";
import { notifyVerificationStatus } from "@/lib/marketplace-notifications";
import { emitAdminVerificationsUpdate } from "@/lib/realtime";
import { verificationService } from "@/services/verification.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request);
    if (!auth.ok) return auth.response;
    const [verifications, personaVerifications] = await Promise.all([
      db.professionalVerification.findMany({
        where: {
          status: { in: ["PENDING", "REJECTED"] },
          user: { deleteUser: 0 },
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              professionalCategory: true,
            },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),
      db.personaVerification.findMany({
        where: { user: { deleteUser: 0 } },
        orderBy: { updatedAt: "desc" },
        take: 100,
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              role: true,
              professionalCategory: true,
            },
          },
        },
      }),
    ]);
    const reviews = await db.verificationDocumentReview.findMany({
      where: { userId: { in: verifications.map((item) => item.userId) } },
    });
    return NextResponse.json({
      verifications: verifications.map((item) => ({
        ...item,
        reviews: reviews.filter((review) => review.userId === item.userId),
      })),
      personaVerifications,
    });
  } catch (error) {
    console.error("admin.verifications.load.failed", error);
    return NextResponse.json(
      { error: "Unable to load verification records.", verifications: [] },
      { status: 500 },
    );
  }
}
export async function PATCH(request: NextRequest) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) return auth.response;
  const currentAdmin = auth.session;
  const parsed = z
    .object({
      userId: z.number().int().positive(),
      status: z.enum(["APPROVED", "REJECTED"]),
      providerInquiryId: z.string().optional(),
      rejectionReason: z.string().trim().max(500).optional(),
      documentKey: z
        .enum(["governmentIdUrl", "licenseUrl", "certificationsJson", "insuranceUrl", "selfieUrl"])
        .optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid verification decision." }, { status: 400 });
  if (parsed.data.providerInquiryId) {
    const result = await verificationService.reviewPersonaVerification({
      providerInquiryId: parsed.data.providerInquiryId,
      adminId: currentAdmin.userId,
      status: parsed.data.status,
      rejectionReason: parsed.data.rejectionReason,
    });
    return NextResponse.json({ personaVerification: result });
  }
  if (parsed.data.documentKey) {
    const review = await db.verificationDocumentReview.upsert({
      where: {
        userId_documentKey: { userId: parsed.data.userId, documentKey: parsed.data.documentKey },
      },
      create: {
        userId: parsed.data.userId,
        documentKey: parsed.data.documentKey,
        status: parsed.data.status,
        reviewedAt: new Date(),
      },
      update: { status: parsed.data.status, reviewedAt: new Date() },
    });
    return NextResponse.json({ review });
  }
  const existingVerification = await db.professionalVerification.findUnique({
    where: { userId: parsed.data.userId },
    select: { userId: true },
  });
  if (!existingVerification) {
    return NextResponse.json(
      { error: "No verification submission found for this professional." },
      { status: 404 },
    );
  }
  await db.$transaction([
    db.professionalVerification.update({
      where: { userId: parsed.data.userId },
      data: { status: parsed.data.status },
    }),
    db.user.update({
      where: { id: parsed.data.userId },
      data: { isVerified: parsed.data.status === "APPROVED" },
    }),
  ]);
  await notifyVerificationStatus({
    userId: parsed.data.userId,
    provider: "Identity & Documents",
    isApproved: parsed.data.status === "APPROVED",
  });
  emitAdminVerificationsUpdate({ userId: parsed.data.userId, status: parsed.data.status });
  return NextResponse.json({ ok: true });
}
