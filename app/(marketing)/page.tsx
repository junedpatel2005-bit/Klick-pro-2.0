import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sessionCookie, verifySession } from "@/lib/auth";
import Landing from "@/routes/index";
import GuestHome from "@/routes/guest-home";
import { readHomeContent } from "@/lib/home-cms-file";
import { readPageTexts } from "@/lib/cms-page-texts";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Klick-Pro — Trusted Marketplace for Clients & Professionals",
  description:
    "Log in or register on Klick-Pro to hire vetted specialists or win quality residential, commercial, and industrial work with milestone escrow safety and zero platform commission.",
};

export default async function HomePage() {
  const token = (await cookies()).get(sessionCookie)?.value;
  let isAuthenticated = false;
  if (token) {
    let role: string | null = null;
    try {
      const session = await verifySession(token);
      role = session.role;
      isAuthenticated = true;
    } catch {
      // Invalid session — fall through to the neutral pre-login home.
    }
    if (role === "PROFESSIONAL") redirect("/professional-home");
  }
  if (!isAuthenticated) {
    return <GuestHome pageTexts={await readPageTexts("guest-home")} />;
  }
  return <Landing isAuthenticated={true} homeContent={await readHomeContent()} />;
}
