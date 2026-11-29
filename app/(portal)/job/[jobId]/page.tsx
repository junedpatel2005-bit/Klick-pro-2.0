import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sessionCookie, verifySession } from "@/lib/auth";
import { encryptRouteToken } from "@/lib/secure-link";
import JobDetails from "@/routes/job.$jobId";

export const metadata: Metadata = {
  title: "Job Details & Proposals",
  description:
    "View project requirements, client details, milestone budgets, and proposal activity on Klick-Pro.",
};

export default async function JobPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (/^\d+$/.test(jobId) && Number.isSafeInteger(Number(jobId)) && Number(jobId) > 0) {
    redirect(`/job/${encryptRouteToken("job", Number(jobId))}`);
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;
  let viewerRole: "CLIENT" | "PROFESSIONAL" | null = null;

  if (token) {
    try {
      const session = await verifySession(token);
      if (session.role === "PROFESSIONAL") {
        redirect(`/professional/job/${jobId}`);
      }
      if (session.role === "CLIENT") {
        viewerRole = "CLIENT";
      }
    } catch {
      // Invalid session; treat as public viewer
    }
  }

  return <JobDetails initialViewerRole={viewerRole} />;
}
