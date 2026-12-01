import { redirect } from "next/navigation";
import { encryptRouteToken } from "@/lib/secure-link";
import JobDetails from "@/routes/job.$jobId";

export default async function ProfessionalMyJobDetailPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  if (/^\d+$/.test(jobId) && Number.isSafeInteger(Number(jobId)) && Number(jobId) > 0) {
    redirect(`/professional/my-jobs/${encryptRouteToken("job", Number(jobId))}`);
  }
  return <JobDetails />;
}
