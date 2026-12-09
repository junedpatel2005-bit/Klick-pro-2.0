import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import YAML from "yaml";
import { sessionCookie, verifySession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function isAdminAuthorized(request: NextRequest) {
  if (process.env.NODE_ENV !== "production") {
    return true;
  }

  const authHeader = request.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  const cookieToken = request.cookies.get(sessionCookie)?.value;
  const token = bearerToken || cookieToken;
  if (!token) return false;

  try {
    const session = await verifySession(token);
    return session.role === "ADMIN";
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const allowed = await isAdminAuthorized(request);
  if (!allowed) {
    return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  }

  try {
    const specPath = path.join(process.cwd(), "docs", "05-api", "openapi.yaml");
    const rawYaml = await fs.readFile(specPath, "utf8");
    const spec = YAML.parse(rawYaml) as Record<string, unknown>;

    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      request.nextUrl.protocol.replace(":", "") ||
      "http";
    const host =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host")?.trim() ||
      request.nextUrl.host;
    const currentOrigin = host ? `${proto}://${host}` : request.nextUrl.origin;

    const existingServers = Array.isArray(spec.servers)
      ? (spec.servers as Array<{ url?: string; description?: string }>)
      : [];
    const hasCurrentOrigin = existingServers.some((srv) => srv?.url === currentOrigin);
    if (!hasCurrentOrigin && currentOrigin) {
      spec.servers = [
        { url: currentOrigin, description: "Current active server" },
        ...existingServers,
      ];
    }

    const wantsYaml =
      request.nextUrl.searchParams.get("format") === "yaml" ||
      (request.headers.get("accept") || "").includes("application/yaml");

    if (wantsYaml) {
      return new NextResponse(YAML.stringify(spec), {
        status: 200,
        headers: {
          "Content-Type": "application/yaml; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json(spec, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Failed to load OpenAPI specification:", error);
    return NextResponse.json(
      { error: "Unable to load OpenAPI specification." },
      { status: 500 },
    );
  }
}
