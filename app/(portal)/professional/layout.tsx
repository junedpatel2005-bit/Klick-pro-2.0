import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifySession, sessionCookie } from "@/lib/auth";
import { getDashboardPathForRole } from "@/lib/role-routes";

async function ensureProfessionalAccess() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) redirect("/login");

  let session;
  try {
    session = await verifySession(token);
  } catch {
    redirect("/login");
  }

  if (session.role !== "PROFESSIONAL") {
    redirect(getDashboardPathForRole(session.role));
  }
}

export default async function ProfessionalLayout({ children }: { children: React.ReactNode }) {
  await ensureProfessionalAccess();
  return <>{children}</>;
}
