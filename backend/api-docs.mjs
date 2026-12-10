import fs from "node:fs/promises";
import path from "node:path";

const SWAGGER_ASSETS = {
  css: {
    filePath: path.join(process.cwd(), "node_modules", "swagger-ui-react", "swagger-ui.css"),
    contentType: "text/css; charset=utf-8",
  },
  js: {
    filePath: path.join(process.cwd(), "node_modules", "swagger-ui-react", "swagger-ui-bundle.js"),
    contentType: "application/javascript; charset=utf-8",
  },
};

const assetCache = new Map();

/**
 * Loads and caches pre-built Swagger UI assets from node_modules/swagger-ui-react.
 */
export async function getSwaggerUiAsset(assetKey) {
  const meta = SWAGGER_ASSETS[assetKey];
  if (!meta) return null;

  let body = assetCache.get(assetKey);
  if (!body) {
    body = await fs.readFile(meta.filePath);
    assetCache.set(assetKey, body);
  }

  return { body, contentType: meta.contentType };
}

/**
 * Generates the standalone HTML page for Backend-only Swagger UI (/api-docs).
 */
export function getBackendApiDocsHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>Klick-Pro API Documentation</title>
  <link rel="icon" href="/favicon.ico">
  <link rel="stylesheet" href="/api-docs/swagger-ui.css">
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #0f172a;
    }
    .docs-topbar {
      position: sticky;
      top: 0;
      z-index: 50;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.85rem 1.5rem;
      background: #0f172a;
      color: #f8fafc;
      border-bottom: 1px solid #1e293b;
    }
    .docs-title {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      font-size: 1rem;
      font-weight: 700;
    }
    .docs-badge {
      padding: 0.2rem 0.55rem;
      border-radius: 9999px;
      background: #1e3a8a;
      color: #bfdbfe;
      font-size: 0.72rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .docs-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .docs-link {
      display: inline-flex;
      align-items: center;
      padding: 0.4rem 0.75rem;
      border-radius: 0.45rem;
      border: 1px solid #334155;
      background: #1e293b;
      color: #e2e8f0;
      font-size: 0.8rem;
      font-weight: 600;
      text-decoration: none;
    }
    .docs-link:hover {
      background: #334155;
    }
    .docs-container {
      max-width: 1400px;
      margin: 1.25rem auto 2.5rem;
      padding: 0 1.25rem;
    }
    #swagger-ui {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 0.75rem;
      padding: 0.75rem 1rem 2rem;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
    }
    .swagger-ui .topbar {
      display: none;
    }
  </style>
</head>
<body>
  <header class="docs-topbar">
    <div class="docs-title">
      <span>Klick-Pro API Documentation</span>
      <span class="docs-badge">Backend Only</span>
    </div>
    <div class="docs-actions">
      <a class="docs-link" href="/api/openapi.json" target="_blank" rel="noopener noreferrer">OpenAPI JSON</a>
      <a class="docs-link" href="/api/openapi.json?format=yaml" target="_blank" rel="noopener noreferrer">OpenAPI YAML</a>
    </div>
  </header>
  <main class="docs-container">
    <div id="swagger-ui"></div>
  </main>
  <script src="/api-docs/swagger-ui-bundle.js"></script>
  <script>
    window.addEventListener("DOMContentLoaded", function () {
      if (!window.SwaggerUIBundle) {
        document.getElementById("swagger-ui").innerHTML =
          '<p style="padding:1rem;color:#b91c1c;font-weight:600;">Failed to load Swagger UI bundle.</p>';
        return;
      }
      window.ui = window.SwaggerUIBundle({
        url: "/api/openapi.json",
        dom_id: "#swagger-ui",
        presets: [window.SwaggerUIBundle.presets.apis],
        layout: "BaseLayout",
        docExpansion: "list",
        defaultModelsExpandDepth: 1,
        persistAuthorization: true,
        displayRequestDuration: true,
        filter: true,
        tryItOutEnabled: true,
      });
    });
  </script>
</body>
</html>`;
}
