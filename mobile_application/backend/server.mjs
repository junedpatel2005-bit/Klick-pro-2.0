import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import pg from "pg";
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, ".env") });

export function createMobileGatewayApp(options = {}) {
  const app = express();
  const gatewayEnabled =
    (options.enabled ?? process.env.MOBILE_GATEWAY_ENABLED === "true") === true;
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  const authSecret = (options.authSecret ?? process.env.AUTH_SECRET ?? "").trim();

  if (gatewayEnabled && !authSecret) {
    throw new Error("[Mobile Backend] AUTH_SECRET is required when MOBILE_GATEWAY_ENABLED=true.");
  }

  const secretKey = authSecret ? new TextEncoder().encode(authSecret) : null;
  const pool =
    options.pool ??
    (gatewayEnabled && databaseUrl
      ? new pg.Pool({ connectionString: databaseUrl, max: 10, idleTimeoutMillis: 30000 })
      : null);

  const allowedOrigins = (process.env.MOBILE_ALLOWED_ORIGINS ?? process.env.APP_URL ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "256kb" }));

  // Quarantine gate: disable legacy mobile gateway until Flutter migrates to Next.js /api/v1/*
  app.use((req, res, next) => {
    if (!gatewayEnabled) {
      return res.status(503).json({
        error: "Mobile Express gateway is quarantined. Use the Next.js /api/v1 endpoints.",
        quarantined: true,
      });
    }
    return next();
  });

  async function authenticateToken(req, res, next) {
    const authHeader = req.headers["authorization"];
    const cookieHeader = req.headers["cookie"];
    let token = null;

    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7).trim();
    } else if (typeof cookieHeader === "string") {
      const match = cookieHeader
        .split(";")
        .map((c) => c.trim().split("="))
        .find(([k]) => k === "servio_session");
      if (match) token = match[1];
    }

    if (!token || !secretKey) {
      return res.status(401).json({ error: "Authentication token is required." });
    }

    try {
      const { payload } = await jwtVerify(token, secretKey);
      const userId = Number(payload.userId);
      if (
        !Number.isSafeInteger(userId) ||
        userId < 1 ||
        typeof payload.sessionId !== "string" ||
        payload.role === "ADMIN"
      ) {
        return res.status(401).json({ error: "Invalid or unauthorized mobile session." });
      }

      if (!pool) {
        return res.status(503).json({ error: "Session verification database unavailable." });
      }

      const { rows } = await pool.query(
        `SELECT s.revoked_at, s.expires_at, u.id, u.role, u.is_active
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.id = $1
         LIMIT 1`,
        [payload.sessionId],
      );
      const row = rows[0];
      if (
        !row ||
        row.revoked_at ||
        new Date(row.expires_at) <= new Date() ||
        !row.is_active ||
        row.id !== userId ||
        row.role === "ADMIN"
      ) {
        return res.status(401).json({ error: "Revoked or inactive mobile session." });
      }

      req.user = { userId: row.id, role: row.role, sessionId: payload.sessionId };
      return next();
    } catch {
      return res.status(401).json({ error: "Invalid or expired session token." });
    }
  }

  app.get("/api/v1/mobile/status", (req, res) => {
    res.json({
      status: "ok",
      service: "Klick-pro Mobile API Gateway",
      quarantined: !gatewayEnabled,
    });
  });

  app.post("/api/v1/mobile/auth/login", async (req, res) => {
    const { emailOrPhone, password } = req.body || {};
    if (!emailOrPhone || typeof password !== "string" || !password) {
      return res.status(400).json({ error: "Email or phone number and password are required." });
    }
    if (!pool || !secretKey) {
      return res.status(503).json({ error: "Authentication service unavailable." });
    }

    try {
      const identifier = String(emailOrPhone).trim().toLowerCase();
      const { rows } = await pool.query(
        `SELECT id, first_name, last_name, email, phone, role, password_hash, is_active, avatar_url, email_verified_at
         FROM users
         WHERE LOWER(email) = $1 OR phone = $1
         LIMIT 1`,
        [identifier],
      );
      const user = rows[0];

      if (
        !user ||
        !user.is_active ||
        user.role === "ADMIN" ||
        (user.role !== "CLIENT" && user.role !== "PROFESSIONAL") ||
        !user.password_hash ||
        !(await bcrypt.compare(password, user.password_hash))
      ) {
        return res.status(401).json({ error: "Invalid credentials or inactive account." });
      }

      if (!user.email_verified_at) {
        return res.status(403).json({ error: "Email verification required." });
      }

      const sessionId = randomUUID();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await pool.query(
        `INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)`,
        [sessionId, user.id, expiresAt],
      );

      const token = await new SignJWT({
        userId: user.id,
        role: user.role,
        sessionId,
      })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("7d")
        .sign(secretKey);

      return res.json({
        success: true,
        token,
        user: {
          id: user.id,
          firstName: user.first_name,
          lastName: user.last_name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          avatarUrl: user.avatar_url ?? null,
        },
      });
    } catch (err) {
      console.error("[Mobile Auth Error]", err);
      return res.status(500).json({ error: "Internal server error during login." });
    }
  });

  app.get("/api/v1/mobile/auth/me", authenticateToken, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT id, first_name, last_name, email, phone, role, avatar_url, is_verified
         FROM users WHERE id = $1 LIMIT 1`,
        [req.user.userId],
      );
      if (!rows[0]) return res.status(404).json({ error: "User not found." });
      const u = rows[0];
      return res.json({
        id: u.id,
        firstName: u.first_name,
        lastName: u.last_name,
        email: u.email,
        phone: u.phone,
        role: u.role,
        avatarUrl: u.avatar_url ?? null,
        isVerified: u.is_verified,
      });
    } catch {
      return res.status(500).json({ error: "Failed to fetch user profile." });
    }
  });

  app.post("/api/v1/mobile/jobs", authenticateToken, async (req, res) => {
    if (req.user.role !== "CLIENT") {
      return res.status(403).json({ error: "Only clients can create jobs." });
    }
    const { title, description, category, estimatedBudget, address } = req.body || {};
    if (typeof title !== "string" || !title.trim() || typeof description !== "string" || !description.trim()) {
      return res.status(400).json({ error: "Job title and description are required." });
    }
    try {
      const budget = Math.max(0, Math.round(Number(estimatedBudget || 0)));
      const { rows } = await pool.query(
        `INSERT INTO client_jobs (user_id, title, category, description, budget_min, budget_max, status, location_address, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5, 'OPEN', $6, NOW(), NOW())
         RETURNING id`,
        [
          req.user.userId,
          title.trim().slice(0, 160),
          typeof category === "string" ? category.trim().slice(0, 100) : null,
          description.trim().slice(0, 5000),
          budget,
          typeof address === "string" ? address.trim().slice(0, 300) : null,
        ],
      );
      return res.status(201).json({ success: true, jobId: rows[0]?.id });
    } catch {
      return res.status(500).json({ error: "Failed to submit job." });
    }
  });

  return app;
}

const isDirectEntry =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectEntry) {
  if (process.env.MOBILE_GATEWAY_ENABLED !== "true") {
    console.error(
      "[Mobile Backend] Quarantined: mobile_application/backend/server.mjs is disabled. Set MOBILE_GATEWAY_ENABLED=true only for isolated security testing with Next.js auth parity.",
    );
    process.exit(1);
  }
  const port = Number(process.env.MOBILE_BACKEND_PORT || 5050);
  const app = createMobileGatewayApp();
  app.listen(port, "127.0.0.1", () => {
    console.log(`[Mobile Backend] Listening on 127.0.0.1:${port}`);
  });
}
