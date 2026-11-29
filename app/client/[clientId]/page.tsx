import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { encryptRouteToken } from "@/lib/secure-link";
import ClientDetails from "@/routes/client/client.$clientId";

export const metadata: Metadata = {
  title: "Client Profile & Project History",
  description: "View verified client profile, hiring history, and project ratings on Klick-Pro.",
};

export default async function ClientPage({
  params,
}: {
  params: Promise<{ clientId: string }>;
}) {
  const { clientId } = await params;
  if (/^\d+$/.test(clientId) && Number.isSafeInteger(Number(clientId)) && Number(clientId) > 0) {
    redirect(`/client/${encryptRouteToken("client", Number(clientId))}`);
  }
  return <ClientDetails />;
}
