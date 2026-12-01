import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sessionCookie, verifySession } from "@/lib/auth";
import { db } from "@/lib/db";
import { encryptRouteToken, resolveRouteEntityId } from "@/lib/secure-link";
import JobDetails from "@/routes/job.$jobId";

export default async function ProfessionalJobsPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  const numJobId = resolveRouteEntityId(jobId, "job", { allowNumeric: true });

  if (numJobId && numJobId > 0) {
    const cookieStore = await cookies();
    const token = cookieStore.get(sessionCookie)?.value;
    if (token) {
      try {
        const session = await verifySession(token);
        if (session.role === "PROFESSIONAL") {
          // If proposal was accepted and project exists, redirect directly to project tracking
          const project = await db.projectTracking.findFirst({
            where: { jobId: numJobId, professionalId: session.userId },
            select: { id: true },
          });
          if (project) {
            redirect(`/project/${encryptRouteToken("project", project.id)}/tracking`);
          }
        }
      } catch (err: unknown) {
        if (err && typeof err === "object" && "digest" in err) {
          throw err;
        }
      }
    }
    if (/^\d+$/.test(jobId)) {
      redirect(`/professional/jobs/${encryptRouteToken("job", numJobId)}`);
    }
  }

  return <JobDetails initialViewerRole="PROFESSIONAL" />;
}
