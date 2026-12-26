import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sessionCookie, verifySession } from "@/lib/auth";
import { encryptRouteToken } from "@/lib/secure-link";
import JobDetails from "@/routes/job.$jobId";

export default async function ProfessionalMyJobDetailPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const token = (await cookies()).get(sessionCookie)?.value;
  let session = null;
  try {
    session = token ? await verifySession(token) : null;
  } catch {
    session = null;
  }
  if (!session) redirect("/login");
  if (!session.emailVerifiedAt) redirect("/verify");
  if (session.role !== "PROFESSIONAL") {
    redirect(session.role === "ADMIN" ? "/admin" : "/dashboard");
  }

  const { jobId } = await params;
  if (/^\d+$/.test(jobId) && Number.isSafeInteger(Number(jobId)) && Number(jobId) > 0) {
    redirect(`/professional/my-jobs/${encryptRouteToken("job", Number(jobId))}`);
  }
  return <JobDetails />;
}
