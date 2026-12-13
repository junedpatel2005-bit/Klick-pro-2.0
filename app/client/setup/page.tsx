import type { Metadata } from "next";
import { ClientProfileSetup } from "@/components/ClientProfileSetup";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { getDashboardPathForRole } from "@/lib/role-routes";

export const metadata: Metadata = {
  title: "Client Profile Setup",
  description: "Complete your client profile, primary address, and contact preferences.",
};

export default async function ClientSetupPage(props: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;
  if (!token) redirect("/login");
  const searchParams = props.searchParams ? await props.searchParams : {};
  const isAutoSetup = searchParams?.profileSetup === "1";
  const skipSetup = cookieStore.get("klick_skip_setup")?.value === "1";
  if (isAutoSetup && skipSetup) {
    redirect("/dashboard");
  }

  let session;
  try {
    session = await verifySession(token);
  } catch {
    redirect("/login");
  }

  if (session.role !== "CLIENT") {
    redirect(getDashboardPathForRole(session.role));
  }

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { emailVerifiedAt: true },
  });
  if (!user?.emailVerifiedAt) redirect("/verify?reason=verify-first");

  return <ClientProfileSetup />;
}
