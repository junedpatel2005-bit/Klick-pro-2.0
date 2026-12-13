import { NextRequest, NextResponse } from "next/server";
import { sessionCookie, verifySession } from "@/lib/auth";
import {
  getOpenJob,
  getProfessional,
  getPublicProfessionalProfile,
  getPublicClientProfile,
  listCategories,
  listOpenJobs,
  listProfessionals,
} from "@/lib/queries/marketplace";
import { resolveRouteEntityId } from "@/lib/secure-link";

export async function GET(request: NextRequest, { params }: { params: Promise<{ resource: string }> }) {
  const { resource } = await params;
  try {
    if (resource === "categories") {
      return NextResponse.json(await listCategories(), {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      });
    }
    if (resource === "professionals") return NextResponse.json(await listProfessionals());
    if (resource === "jobs") return NextResponse.json(await listOpenJobs());
    if (resource === "professional") {
      const parsedId = resolveRouteEntityId(
        new URL(request.url).searchParams.get("id"),
        "pro",
        { allowNumeric: true },
      );
      if (!parsedId)
        return NextResponse.json(
          { error: "A valid professional id is required." },
          { status: 400 },
        );
      const professional = await getProfessional(parsedId);
      return professional
        ? NextResponse.json(professional)
        : NextResponse.json({ error: "Professional not found." }, { status: 404 });
    }
    if (resource === "professional-detail") {
      const rawId = new URL(request.url).searchParams.get("id")?.trim();
      const numId = resolveRouteEntityId(rawId, "pro", { allowNumeric: false });
      if (!numId) {
        return NextResponse.json({ error: "Professional not found." }, { status: 404 });
      }
      const professional = await getPublicProfessionalProfile(numId);
      return professional
        ? NextResponse.json(professional)
        : NextResponse.json({ error: "Professional not found." }, { status: 404 });
    }
    if (resource === "client-detail" || resource === "client") {
      const rawId = new URL(request.url).searchParams.get("id")?.trim();
      const numId = resolveRouteEntityId(rawId, "client", { allowNumeric: false });
      if (!numId) {
        return NextResponse.json({ error: "Client not found." }, { status: 404 });
      }
      const client = await getPublicClientProfile(numId);
      return client
        ? NextResponse.json(client)
        : NextResponse.json({ error: "Client not found." }, { status: 404 });
    }
    if (resource === "job") {
      const parsedId = resolveRouteEntityId(
        new URL(request.url).searchParams.get("id"),
        "job",
        { allowNumeric: false },
      );
      if (!parsedId)
        return NextResponse.json({ error: "Job not found." }, { status: 404 });
      const token = request.cookies.get(sessionCookie)?.value;
      let viewer: { userId?: number; role?: string } | null = null;
      if (token) {
        try {
          const session = await verifySession(token);
          viewer = { userId: session.userId, role: session.role };
        } catch {
          viewer = null;
        }
      }
      const job = await getOpenJob(parsedId, viewer);
      return job
        ? NextResponse.json(job)
        : NextResponse.json({ error: "Job not found." }, { status: 404 });
    }
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    console.error("marketplace.request.failed", { resource, error });
    return NextResponse.json({ error: "Unable to load marketplace data." }, { status: 500 });
  }
}
