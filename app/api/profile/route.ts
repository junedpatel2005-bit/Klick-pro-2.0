import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { PERSON_NAME_REGEX } from "@/lib/validation-utils";

const profileSchema = z.object({
  firstName: z
    .string({ error: "First name is required." })
    .trim()
    .min(1, "First name is required.")
    .max(80, "First name cannot exceed 80 characters.")
    .regex(PERSON_NAME_REGEX, "First name may only contain letters, spaces, hyphens, apostrophes, and periods."),
  lastName: z
    .string({ error: "Last name is required." })
    .trim()
    .min(1, "Last name is required.")
    .max(80, "Last name cannot exceed 80 characters.")
    .regex(PERSON_NAME_REGEX, "Last name may only contain letters, spaces, hyphens, apostrophes, and periods."),
  address: z
    .string({ error: "Address is required." })
    .trim()
    .min(1, "Address is required.")
    .max(1000, "Address must be under 1000 characters."),
  profilePhotoUrl: z
    .string()
    .max(2048)
    .refine(
      (val) =>
        !val ||
        (val.startsWith("/") && !val.startsWith("//") && !val.includes("\\")) ||
        val.startsWith("http://") ||
        val.startsWith("https://"),
      "Enter a valid photo URL.",
    )
    .optional()
    .nullable()
    .or(z.literal("")),
  phone: z.string().trim().max(30).optional().nullable().or(z.literal("")),
});

async function getSession(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return null;
  try {
    return await verifySession(token);
  } catch {
    return null;
  }
}

async function getClient(request: NextRequest) {
  const session = await getSession(request);
  if (!session)
    return { error: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  if (session.role !== "CLIENT")
    return {
      error: NextResponse.json(
        { error: "This profile is only available to clients." },
        { status: 403 },
      ),
    };
  const user = await db.user.findUnique({ where: { id: session.userId } });
  if (!user?.isActive)
    return { error: NextResponse.json({ error: "Account is unavailable." }, { status: 401 }) };
  return { user };
}

export async function GET(request: NextRequest) {
  const result = await getClient(request);
  if ("error" in result) return result.error;
  const { user } = result;
  const profile = await db.clientProfile.findFirst({
    where: { userId: user.id },
    include: { savedLocations: true },
  });
  return NextResponse.json({
    account: {
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      phoneVerifiedAt: user.phoneVerifiedAt,
      avatarUrl: user.avatarUrl,
      address: user.address,
    },
    profile,
  });
}

export async function POST(request: NextRequest) {
  const result = await getClient(request);
  if ("error" in result) return result.error;
  const { user } = result;
  if (!user.emailVerifiedAt)
    return NextResponse.json(
      { error: "Please verify your email before completing your profile." },
      { status: 403 },
    );
  const parsed = profileSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Please review your profile details." },
      { status: 400 },
    );
  const data = parsed.data;
  if (data.phone && data.phone !== user.phone) {
    const duplicate = await db.user.findFirst({
      where: { phone: data.phone, id: { not: user.id }, deleteUser: 0 },
    });
    if (duplicate)
      return NextResponse.json(
        { error: "This phone number is already registered." },
        { status: 409 },
      );
  }
  const existing = await db.clientProfile.findFirst({ where: { userId: user.id } });
  const profilePhotoUrl =
    data.profilePhotoUrl && data.profilePhotoUrl.trim().length > 0
      ? data.profilePhotoUrl.trim()
      : existing?.profilePhotoUrl || user.avatarUrl || null;
  const fullName = `${data.firstName} ${data.lastName}`;
  const profileData = {
    fullName,
    phone: data.phone || user.phone || "",
    address: data.address,
    profilePhotoUrl,
  };
  const primaryLocation = await db.$transaction(async (tx) => {
    const profile = existing
      ? await tx.clientProfile.update({ where: { id: existing.id }, data: profileData })
      : await tx.clientProfile.create({
          data: { userId: user.id, email: user.email, ...profileData },
        });
    await tx.user.update({
      where: { id: user.id },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        address: data.address,
        avatarUrl: profilePhotoUrl,
        phone: data.phone || null,
      },
    });
    const sameAddress = await tx.clientSavedLocation.findFirst({
      where: { clientProfileId: profile.id, address: data.address },
    });
    if (sameAddress) {
      await tx.clientSavedLocation.updateMany({
        where: { clientProfileId: profile.id },
        data: { isPrimary: false },
      });
      return tx.clientSavedLocation.update({
        where: { id: sameAddress.id },
        data: { isPrimary: true },
      });
    }
    const existingPrimary = await tx.clientSavedLocation.findFirst({
      where: { clientProfileId: profile.id, isPrimary: true },
    });
    await tx.clientSavedLocation.updateMany({
      where: { clientProfileId: profile.id },
      data: { isPrimary: false },
    });
    return existingPrimary
      ? tx.clientSavedLocation.update({
          where: { id: existingPrimary.id },
          data: { address: data.address, isPrimary: true },
        })
      : tx.clientSavedLocation.create({
          data: {
            clientProfileId: profile.id,
            label: "Primary Address",
            address: data.address,
            isPrimary: true,
          },
        });
  });
  return NextResponse.json({ success: true, primaryLocation });
}
