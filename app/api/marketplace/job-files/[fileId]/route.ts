import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sessionCookie, verifySession } from "@/lib/auth";
import { isProjectFileNotFound, readProjectFile } from "@/lib/project-file-storage";
import { logServerError } from "@/lib/server-logger";

export const runtime = "nodejs";

async function resolveOptionalSession(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  const token = bearerToken || request.cookies.get(sessionCookie)?.value;
  if (!token) return null;
  try {
    return await verifySession(token);
  } catch {
    return null;
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ fileId: string }> },
) {
  try {
    const fileId = Number((await params).fileId);
    if (!Number.isSafeInteger(fileId) || fileId < 1) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }

    const file = await db.storedFile.findUnique({
      where: { id: fileId },
      include: {
        jobAttachments: {
          take: 1,
          include: {
            job: {
              select: {
                id: true,
                userId: true,
                status: true,
              },
            },
          },
        },
      },
    });

    if (!file || !file.purpose.startsWith("job-attachment")) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }

    const session = await resolveOptionalSession(request);
    const isAdmin = session?.role === "ADMIN";
    const attachment = file.jobAttachments[0] ?? null;
    const job = attachment?.job ?? null;
    const wantsDownload = request.nextUrl.searchParams.get("download") === "1";

    let isOwner = file.ownerId === session?.userId;
    let isSelectedProfessional = false;
    let isApplicantProfessional = false;

    if (job) {
      isOwner = job.userId === session?.userId;
      if (session?.userId && session.role === "PROFESSIONAL") {
        const [tracking, acceptedRequest, applicantRequest] = await Promise.all([
          db.projectTracking.findFirst({
            where: { jobId: job.id, professionalId: session.userId },
            select: { id: true },
          }),
          db.projectRequest.findFirst({
            where: { jobId: job.id, professionalId: session.userId, status: "ACCEPTED" },
            select: { id: true },
          }),
          db.projectRequest.findFirst({
            where: { jobId: job.id, professionalId: session.userId },
            select: { id: true },
          }),
        ]);
        isSelectedProfessional = Boolean(tracking || acceptedRequest);
        isApplicantProfessional = Boolean(applicantRequest);
      }

      if (wantsDownload) {
        if (!isOwner && !isAdmin && !isSelectedProfessional) {
          return NextResponse.json(
            {
              error:
                "Only the selected professional for this job, the client, or an admin can download this file.",
            },
            { status: 403 },
          );
        }
      } else {
        // Inline preview requires sign-in (matches job page auth; prevents anonymous enumeration).
        if (!session) {
          return NextResponse.json({ error: "Sign-in required to view this file." }, { status: 401 });
        }
        const canPreviewClosed = job.status === "CLOSED" && isApplicantProfessional;
        if (
          job.status !== "OPEN" &&
          !isOwner &&
          !isAdmin &&
          !isSelectedProfessional &&
          !canPreviewClosed
        ) {
          return NextResponse.json({ error: "File not found." }, { status: 404 });
        }
      }
    } else {
      // Draft file uploaded during Post Job before Job creation
      if (!isOwner && !isAdmin) {
        return NextResponse.json({ error: "File not found." }, { status: 404 });
      }
    }

    const bytes = await readProjectFile(file.storageKey);
    const totalLength = bytes.byteLength;
    const safeName = file.fileName.replace(/[\\\r\n"]/g, "_");
    const mimeType = file.mimeType || "application/octet-stream";
    const disposition = wantsDownload ? "attachment" : "inline";

    const headers: Record<string, string> = {
      "Content-Type": mimeType,
      "Accept-Ranges": "bytes",
      "Content-Disposition": `${disposition}; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    };

    // Guard SVG inline previews against script execution
    if (!wantsDownload && mimeType.includes("svg")) {
      headers["Content-Security-Policy"] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
    }

    const rangeHeader = request.headers.get("range");
    if (rangeHeader && rangeHeader.startsWith("bytes=") && totalLength > 0) {
      const [rawStart, rawEnd] = rangeHeader.replace("bytes=", "").split("-");
      const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
      const end = rawEnd ? Math.min(Number.parseInt(rawEnd, 10), totalLength - 1) : totalLength - 1;

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        end < start ||
        start >= totalLength
      ) {
        return new NextResponse(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${totalLength}` },
        });
      }

      const slice = bytes.subarray(start, end + 1);
      const body = new Uint8Array(slice.byteLength);
      body.set(slice);
      return new NextResponse(body.buffer, {
        status: 206,
        headers: {
          ...headers,
          "Content-Range": `bytes ${start}-${end}/${totalLength}`,
          "Content-Length": String(body.byteLength),
        },
      });
    }

    const body = new Uint8Array(totalLength);
    body.set(bytes);
    headers["Content-Length"] = String(totalLength);
    return new NextResponse(body.buffer, { status: 200, headers });
  } catch (error) {
    if (isProjectFileNotFound(error)) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }
    logServerError("marketplace.job_file.read.failed", error, {
      requestId: request.headers.get("x-request-id"),
    });
    return NextResponse.json({ error: "Unable to load this file right now." }, { status: 500 });
  }
}
