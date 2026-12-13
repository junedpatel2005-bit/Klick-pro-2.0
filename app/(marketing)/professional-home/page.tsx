import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { getDashboardPathForRole } from "@/lib/role-routes";
import ProfessionalHome from "@/routes/professional-home";
import { readProfessionalHomeContent } from "@/lib/home-cms-file";
import { readPageTexts } from "@/lib/cms-page-texts";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Professional Workspace Home",
  description:
    "Discover open client requirements, submit quotes, track ongoing projects, and manage your earnings with 100% milestone payouts.",
};

export default async function ProfessionalHomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;
  if (!token) redirect("/login");

  let session;
  try {
    session = await verifySession(token);
  } catch {
    redirect("/login");
  }
  if (session.role !== "PROFESSIONAL") redirect(getDashboardPathForRole(session.role));

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: {
      emailVerifiedAt: true,
      lastLoginAt: true,
      professionalCategory: true,
      professionalLatitude: true,
      professionalLongitude: true,
    },
  });

  if (!user?.emailVerifiedAt) redirect("/verify");
  const skipSetup = cookieStore.get("klick_skip_setup")?.value === "1";
  if (
    !skipSetup &&
    !user.lastLoginAt &&
    (!user.professionalCategory ||
      user.professionalLatitude === null ||
      user.professionalLongitude === null)
  ) {
    redirect("/professional/setup?profileSetup=1");
  }

  const [homeContent, pageTexts] = await Promise.all([
    readProfessionalHomeContent(),
    readPageTexts("professional-home"),
  ]);
  return <ProfessionalHome homeContent={homeContent} pageTexts={pageTexts} />;
}
