import { redirect } from "next/navigation";
import { encryptRouteToken, resolveRouteEntityId } from "@/lib/secure-link";

export default async function ProjectRedirect({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const decodedId = resolveRouteEntityId(projectId, "project", { allowNumeric: true });
  const target = decodedId ? encryptRouteToken("project", decodedId) : projectId;
  redirect(`/project/${target}/tracking`);
}
