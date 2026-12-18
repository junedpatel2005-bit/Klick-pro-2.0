import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV !== "production";
const isTls = !isDevelopment && (process.env.APP_URL?.startsWith("https://") ?? false);
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://maps.googleapis.com https://www.googletagmanager.com${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://maps.gstatic.com https://lh3.googleusercontent.com https://*.googleusercontent.com https://www.google-analytics.com https://www.googletagmanager.com",
  "media-src 'self' blob: data:",
  "font-src 'self' data: https://fonts.gstatic.com",
  // Sentry ingest is required for browser error reporting: without it the CSP
  // silently drops every client-side event. Narrow these wildcards to the exact
  // host from NEXT_PUBLIC_SENTRY_DSN once it is known.
  `connect-src 'self'${isDevelopment ? " http://localhost:5000 ws://localhost:5000" : ""} https://api.razorpay.com https://maps.googleapis.com https://places.googleapis.com https://*.googleapis.com https://*.gstatic.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io`,
  "frame-src 'self' blob: https://checkout.razorpay.com https://api.razorpay.com https://www.google.com https://maps.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  // Dev runs on plain http://localhost:3000. This directive rewrites ws:// to
  // wss://, so the browser attempts a TLS handshake against the HTTP dev
  // server and Socket.IO fails with "websocket error". Production is served
  // over TLS, so keep the directive there only.
  ...(isTls ? ["upgrade-insecure-requests"] : []),
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  distDir:
    process.env.NEXT_DIST_DIR ||
    (process.env.IS_BACKEND === "true" || process.env.PORT === "5000"
      ? ".next-backend"
      : ".next-frontend"),
  serverExternalPackages: ["@react-pdf/renderer", "pg", "bcryptjs"],
  images: { remotePatterns: [] },
  experimental: {
    proxyClientMaxBodySize: "105mb",
    optimizePackageImports: [
      "lucide-react",
      "date-fns",
      "lodash-es",
      "@radix-ui/react-alert-dialog",
      "@radix-ui/react-avatar",
      "@radix-ui/react-checkbox",
      "@radix-ui/react-dialog",
      "@radix-ui/react-dropdown-menu",
      "@radix-ui/react-label",
      "@radix-ui/react-select",
      "@radix-ui/react-separator",
      "@radix-ui/react-slot",
      "@radix-ui/react-tabs",
      "@radix-ui/react-toggle",
      "@radix-ui/react-tooltip",
      "sonner",
    ],
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  async redirects() {
    return [
      {
        source: "/ladmin",
        destination: "/admin",
        permanent: false,
      },
      {
        source: "/privacy",
        destination: "/privacy-policy",
        permanent: true,
      },
      {
        source: "/jobs",
        destination: "/services",
        permanent: false,
      },
      {
        source: "/professionals",
        destination: "/discover",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    const isFrontend = process.env.IS_FRONTEND === "true";
    const backendUrl = process.env.BACKEND_URL || "http://localhost:5000";

    if (isFrontend) {
      return [
        { source: "/api/v1/:path*", destination: `${backendUrl}/api/v1/:path*` },
        { source: "/api/realtime/:path*", destination: `${backendUrl}/api/realtime/:path*` },
        { source: "/api/:path*", destination: `${backendUrl}/api/:path*` },
      ];
    }

    return [
      { source: "/api/v1/:path*", destination: "/api/:path*" },
    ];
  },
  async headers() {
    return [
      {
        // Documents and API responses only. Immutable build assets under
        // _next/static gain nothing from a CSP or Permissions-Policy.
        source: "/((?!_next/static|_next/image).*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          ...(isTls
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=63072000; includeSubDomains; preload",
                },
              ]
            : []),
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
