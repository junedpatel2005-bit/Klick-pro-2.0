import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { encryptRouteToken } from "@/lib/secure-link";
import ProDetails from "@/routes/professional/pro.$proId";

export const metadata: Metadata = {
  title: "Professional Profile & Services",
  description:
    "View verified specialist credentials, past client reviews, ratings, and service rates on Klick-Pro.",
};

export default async function ProPage({
  params,
}: {
  params: Promise<{ proId: string }>;
}) {
  const { proId } = await params;
  if (/^\d+$/.test(proId) && Number.isSafeInteger(Number(proId)) && Number(proId) > 0) {
    redirect(`/pro/${encryptRouteToken("pro", Number(proId))}`);
  }
  return <ProDetails />;
}
