import { cookies } from "next/headers";
import { sessionCookie, verifySession } from "@/lib/auth";
import { readPageTexts } from "@/lib/cms-page-texts";
import { getCompleteCategoryHierarchy } from "@/lib/queries/categories-hierarchy";
import { ServicesCatalog } from "@/components/ServicesCatalog";

export const dynamic = "force-dynamic";

export { ServicesCatalog };

export default async function Services() {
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
  const [data, pageTexts] = await Promise.all([
    getCompleteCategoryHierarchy(),
    readPageTexts("services"),
  ]);
  return <ServicesCatalog data={data} pageTexts={pageTexts} isAuthenticated={isAuthenticated} />;
}
