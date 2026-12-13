import type { Metadata } from "next";
import { ProfessionalProfileSetup } from "@/components/ProfessionalProfileSetup";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { getDashboardPathForRole } from "@/lib/role-routes";

export const metadata: Metadata = {
  title: "Professional Profile Setup",
  description: "Set up your professional service categories, skills, service area, and rates.",
};

export default async function ProfessionalSetupPage(props: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;
  if (!token) redirect("/login");
  const searchParams = props.searchParams ? await props.searchParams : {};
  const isAutoSetup = searchParams?.profileSetup === "1";
  const skipSetup = cookieStore.get("klick_skip_setup")?.value === "1";
  if (isAutoSetup && skipSetup) {
    redirect("/professional-home");
  }

  let session;
  try {
    session = await verifySession(token);
  } catch {
    redirect("/login");
  }

  if (session.role !== "PROFESSIONAL") {
    redirect(getDashboardPathForRole(session.role));
  }

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { emailVerifiedAt: true },
  });
  if (!user?.emailVerifiedAt) redirect("/verify?reason=verify-first");

  return <ProfessionalProfileSetup />;
}
