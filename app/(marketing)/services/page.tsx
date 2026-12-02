import { cookies } from "next/headers";
import { sessionCookie, verifySession } from "@/lib/auth";
import { getCompleteCategoryHierarchy } from "@/lib/queries/categories-hierarchy";
import { ServicesCatalog } from "@/components/ServicesCatalog";
import type { PageTextsMap } from "@/components/cms/CmsText";

export { ServicesCatalog };

export default async function Services({
  pageTexts,
}: {
  pageTexts?: PageTextsMap;
} = {}) {
  const token = (await cookies()).get(sessionCookie)?.value;
  let isAuthenticated = false;
  if (token) {
    try {
      await verifySession(token);
      isAuthenticated = true;
    } catch {
      // Invalid session — treat as guest.
    }
  }
  const data = await getCompleteCategoryHierarchy();
  return <ServicesCatalog data={data} pageTexts={pageTexts} isAuthenticated={isAuthenticated} />;
}
