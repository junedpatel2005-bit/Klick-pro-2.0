import "dotenv/config";
import { createServer } from "node:http";
import { rmSync } from "node:fs";
import { parse } from "node:url";
import { jwtVerify } from "jose";
import next from "next";
import pg from "pg";
import { Server } from "socket.io";
import { SOCKET_SESSION_QUERY } from "./src/lib/socket-session-sql.mjs";
import { getBackendDashboardHtml } from "./backend/dashboard.mjs";
import { getBackendApiDocsHtml, getSwaggerUiAsset } from "./backend/api-docs.mjs";

const { Pool } = pg;

// Without a database the socket handshake cannot check whether a session has
// been revoked or the account deactivated, and it would accept both. Degrading
// that way is acceptable while developing, never in production.
if (process.env.NODE_ENV === "production" && !process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is required in production: without it the realtime handshake cannot verify session revocation.",
  );
}
if (!process.env.DATABASE_URL) {
  console.warn(
    "[klick-pro] DATABASE_URL is not set - realtime connections will skip the session revocation check.",
  );
}

// One small lookup per socket handshake. Kept at max 1 so this pool does not
// consume connections the request path needs (see the pool in src/lib/db.ts).
const dbPool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 1, idleTimeoutMillis: 30000 })
  : null;

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME ?? "localhost";
const port = Number(process.env.PORT ?? 3000);
const useWebpack = process.env.NEXT_WEBPACK === "1" || process.env.NEXT_WEBPACK === "true";
const isBackendMode = process.env.IS_BACKEND === "true" || port === 5000;

const app = next({
  dev,
  hostname,
  port,
  ...(dev ? (useWebpack ? { webpack: true } : { turbopack: true }) : {}),
});
const handler = app.getRequestHandler();
const allowedOrigin = process.env.REALTIME_ALLOWED_ORIGIN ?? process.env.APP_URL;

function cookieValue(cookieHeader, name) {
  return cookieHeader
    ?.split(";")
    .map((part) => part.trim().split("=", 2))
    .find(([key]) => key === name)?.[1];
}

async function isAdminSessionRequest(request) {
  const token = cookieValue(request.headers.cookie, "servio_session");
  if (!token || !process.env.AUTH_SECRET) return false;
  try {
    const { payload } = await jwtVerify(token, secret);
    const userId = Number(payload.userId);
    if (!Number.isSafeInteger(userId) || userId < 1 || payload.role !== "ADMIN") return false;
    if (dbPool) {
      if (typeof payload.sessionId !== "string") return false;
      const { rows } = await dbPool.query(SOCKET_SESSION_QUERY, [payload.sessionId]);
      const sessionRow = rows[0];
      if (
        !sessionRow ||
        sessionRow.revoked_at ||
        new Date(sessionRow.expires_at) <= new Date() ||
        !(sessionRow.isActive ?? sessionRow.is_active) ||
        sessionRow.role !== "ADMIN"
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

await app.prepare();
const httpServer = createServer(async (request, response) => {
  const parsedUrl = parse(request.url, true);
  const pathname = parsedUrl.pathname || "/";

  // Dedicated Backend Handling when running on Port 5000 (Backend Mode)
  if (isBackendMode) {
    const securityHeaders = {
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cache-Control": "no-store",
    };

    if (pathname === "/api/backend-status") {
      if (!(await isAdminSessionRequest(request))) {
        response.writeHead(403, { "Content-Type": "application/json", ...securityHeaders });
        response.end(JSON.stringify({ error: "Admin access required." }));
        return;
      }
      let dbConnected = false;
      let latencyMs = null;
      if (dbPool) {
        try {
          const start = Date.now();
          await dbPool.query("SELECT 1");
          latencyMs = Date.now() - start;
          dbConnected = true;
        } catch {}
      }
      response.writeHead(200, { "Content-Type": "application/json", ...securityHeaders });
      response.end(
        JSON.stringify(
          {
            status: "online",
            service: "Klick-Pro Backend API & Realtime Gateway",
            port,
            database: { connected: dbConnected, latencyMs },
            realtime: "active",
            uptimeSeconds: Math.floor(process.uptime()),
            timestamp: new Date().toISOString(),
          },
          null,
          2,
        ),
      );
      return;
    }

    if (pathname === "/" || pathname === "/backend") {
      if (!(await isAdminSessionRequest(request))) {
        response.writeHead(307, { Location: "/admin/login", ...securityHeaders });
        response.end();
        return;
      }
      try {
        const html = await getBackendDashboardHtml(request, { port, dbPool });
        response.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'self'",
          ...securityHeaders,
        });
        response.end(html);
        return;
      } catch (dashErr) {
        console.error("[Backend Dashboard Error]", dashErr);
      }
    }

    if (
      pathname === "/api-docs" ||
      pathname === "/api-docs/" ||
      pathname === "/api-docs/swagger-ui.css" ||
      pathname === "/api-docs/swagger-ui-bundle.js"
    ) {
      const apiDocsEnabled = dev || process.env.ENABLE_API_DOCS === "true";
      const authorized = apiDocsEnabled && (dev || (await isAdminSessionRequest(request)));
      if (!authorized) {
        response.writeHead(404, {
          "Content-Type": "text/plain; charset=utf-8",
          "X-Robots-Tag": "noindex, nofollow",
          ...securityHeaders,
        });
        if (request.method !== "HEAD") response.end("Not Found");
        else response.end();
        return;
      }

      if (pathname === "/api-docs/swagger-ui.css" || pathname === "/api-docs/swagger-ui-bundle.js") {
        try {
          const assetKey = pathname.endsWith(".css") ? "css" : "js";
          const asset = await getSwaggerUiAsset(assetKey);
          if (!asset) {
            response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...securityHeaders });
            response.end("Not Found");
            return;
          }
          response.writeHead(200, {
            "Content-Type": asset.contentType,
            "X-Robots-Tag": "noindex, nofollow",
            ...securityHeaders,
          });
          response.end(request.method === "HEAD" ? undefined : asset.body);
          return;
        } catch (assetErr) {
          console.error("[Backend API Docs Asset Error]", assetErr);
          response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8", ...securityHeaders });
          response.end("Failed to load Swagger UI asset");
          return;
        }
      }

      const html = getBackendApiDocsHtml();
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "X-Robots-Tag": "noindex, nofollow",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'",
        ...securityHeaders,
      });
      response.end(request.method === "HEAD" ? undefined : html);
      return;
    }

    const isApiOrAsset =
      pathname.startsWith("/api/") ||
      pathname.startsWith("/_next/") ||
      pathname === "/favicon.ico" ||
      pathname === "/robots.txt";
    const isAdminRoute = pathname.startsWith("/admin");
    if (!isApiOrAsset && !isAdminRoute && (request.method === "GET" || request.method === "HEAD")) {
      response.writeHead(307, { Location: `http://localhost:3000${request.url}` });
      response.end();
      return;
    }
  }

  handler(request, response, parsedUrl);
});
const io = new Server(httpServer, {
  path: "/api/realtime",
  cors: allowedOrigin ? { origin: allowedOrigin, credentials: true } : undefined,
});
const secret = new TextEncoder().encode(process.env.AUTH_SECRET ?? "");

io.use(async (socket, nextSocket) => {
  try {
    const token = cookieValue(socket.handshake.headers.cookie, "servio_session");
    if (!token || !process.env.AUTH_SECRET) throw new Error("Missing session");
    const { payload } = await jwtVerify(token, secret);
    const userId = Number(payload.userId);
    if (!Number.isSafeInteger(userId) || userId < 1) throw new Error("Invalid session");

    let effectiveRole = payload.role;
    if (dbPool) {
      if (typeof payload.sessionId !== "string") throw new Error("Missing session ID");
      const { rows } = await dbPool.query(SOCKET_SESSION_QUERY, [payload.sessionId]);
      const sessionRow = rows[0];
      if (
        !sessionRow ||
        sessionRow.revoked_at ||
        new Date(sessionRow.expires_at) <= new Date() ||
        !(sessionRow.isActive ?? sessionRow.is_active)
      ) {
        throw new Error("Revoked or inactive session");
      }
      if (sessionRow.role) {
        effectiveRole = sessionRow.role;
      }
    }

    socket.data.userId = userId;
    socket.data.role = effectiveRole;
    nextSocket();
  } catch (err) {
    if (dev) {
      console.error("[Realtime Handshake Error]", err?.message || err);
    }
    nextSocket(new Error("Unauthorized realtime connection"));
  }
});

io.on("connection", (socket) => {
  socket.join(`user:${socket.data.userId}`);
  if (socket.data.role === "ADMIN") {
    socket.join("admins");
    socket.join("admin:room");
  }
});
globalThis.__servioIo = io;

const LOOPBACK_ALIASES = new Set(["0.0.0.0", "::", "127.0.0.1", "::1"]);
const browseHost = LOOPBACK_ALIASES.has(hostname) ? "localhost" : hostname;

httpServer.listen(port, hostname, () => {
  console.log(`> Klick-pro ready on http://${browseHost}:${port} (bound to ${hostname})`);

  // Autonomous Milestone Validity Cron Worker
  const MILESTONE_CRON_INTERVAL_MS = 15 * 60 * 1000;
  async function runMilestoneValidityCron() {
    try {
      const cronSecret = process.env.CRON_SECRET || "";
      const headers = { "x-internal-loopback": "true" };
      if (cronSecret) {
        headers["authorization"] = `Bearer ${cronSecret}`;
      }
      const response = await fetch(`http://127.0.0.1:${port}/api/cron/milestone-releases`, {
        method: "GET",
        headers,
      });
      if (response.ok) {
        const data = await response.json().catch(() => null);
        if (data?.processed > 0) {
          console.log(`[ESCROW CRON] Auto-released ${data.processed} expired milestone(s) at ${new Date().toISOString()}`);
        }
      }
    } catch (cronErr) {
      // Server may still be warming up or restarting; keep loop silent
    }
  }

  // Initial check 30 seconds after boot, then recurring every 15 minutes
  setTimeout(runMilestoneValidityCron, 30 * 1000);
  setInterval(runMilestoneValidityCron, MILESTONE_CRON_INTERVAL_MS);
});
