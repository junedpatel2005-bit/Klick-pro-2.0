import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";

const ROOT = process.cwd();
const MASTER_SPEC = path.join(ROOT, "docs", "05-api", "openapi.yaml");
const MIRROR_SPECS = [
  path.join(ROOT, "openapi.yaml"),
  path.join(ROOT, "backend", "openapi.yaml"),
];

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
const FN_RE = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;
const CONST_RE = /export\s+const\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;
const REEXPORT_RE = /export\s*\{([^}]+)\}/g;

function walkRoutes(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkRoutes(full));
    else if (entry.name === "route.ts") results.push(full);
  }
  return results;
}

function toOpenApiPath(routeFile) {
  const relDir = path.relative(path.join(ROOT, "app"), path.dirname(routeFile)).replace(/\\/g, "/");
  return "/" + relDir.replace(/\[(?:\.\.\.)?([^\]]+)\]/g, (_, name) => `{${name}}`);
}

function extractMethods(routeFile) {
  const src = fs.readFileSync(routeFile, "utf8");
  const methods = new Set();
  for (const match of src.matchAll(FN_RE)) methods.add(match[1].toLowerCase());
  for (const match of src.matchAll(CONST_RE)) methods.add(match[1].toLowerCase());
  for (const match of src.matchAll(REEXPORT_RE)) {
    for (const part of match[1].split(",")) {
      const exported = part.trim().split(/\s+as\s+/).pop()?.trim();
      if (exported && HTTP_METHODS.includes(exported)) {
        methods.add(exported.toLowerCase());
      }
    }
  }
  return [...methods];
}

const args = new Set(process.argv.slice(2));
const rawSpec = fs.readFileSync(MASTER_SPEC, "utf8");

if (args.has("--sync")) {
  for (const mirror of MIRROR_SPECS) {
    fs.writeFileSync(mirror, rawSpec, "utf8");
    console.log(`Synced ${path.relative(ROOT, mirror)} from docs/05-api/openapi.yaml`);
  }
}

const parsed = YAML.parse(rawSpec);
if (!parsed || typeof parsed !== "object" || !parsed.openapi || !parsed.paths) {
  console.error("Invalid OpenAPI specification: missing 'openapi' or 'paths'.");
  process.exit(1);
}

const paths = parsed.paths;
const operationIds = new Map();
let totalOperations = 0;

for (const [apiPath, pathItem] of Object.entries(paths)) {
  if (!pathItem || typeof pathItem !== "object") continue;
  for (const method of HTTP_METHODS.map((m) => m.toLowerCase())) {
    const op = pathItem[method];
    if (!op) continue;
    totalOperations++;
    if (op.operationId) {
      if (operationIds.has(op.operationId)) {
        console.error(
          `Duplicate operationId '${op.operationId}' at ${method.toUpperCase()} ${apiPath} and ${operationIds.get(op.operationId)}`,
        );
        process.exit(1);
      }
      operationIds.set(op.operationId, `${method.toUpperCase()} ${apiPath}`);
    }
  }
}

const routeFiles = walkRoutes(path.join(ROOT, "app", "api"));
const missingPaths = [];
const missingMethods = [];

for (const file of routeFiles) {
  const apiPath = toOpenApiPath(file);
  const methods = extractMethods(file);
  const specEntry = paths[apiPath];
  if (!specEntry || typeof specEntry !== "object") {
    missingPaths.push({ apiPath, methods, file: path.relative(ROOT, file).replace(/\\/g, "/") });
    continue;
  }
  const undocumented = methods.filter((m) => !specEntry[m]);
  if (undocumented.length > 0) {
    missingMethods.push({
      apiPath,
      missing: undocumented.map((m) => m.toUpperCase()),
      file: path.relative(ROOT, file).replace(/\\/g, "/"),
    });
  }
}

const outOfSyncMirrors = [];
for (const mirror of MIRROR_SPECS) {
  if (!fs.existsSync(mirror) || fs.readFileSync(mirror, "utf8") !== rawSpec) {
    outOfSyncMirrors.push(path.relative(ROOT, mirror));
  }
}

if (missingPaths.length > 0 || missingMethods.length > 0 || outOfSyncMirrors.length > 0) {
  console.error("OpenAPI coverage check FAILED:");
  if (missingPaths.length > 0) {
    console.error(`  Missing paths (${missingPaths.length}):`);
    for (const item of missingPaths) {
      console.error(`    - ${item.apiPath} [${item.methods.join(", ").toUpperCase()}] (${item.file})`);
    }
  }
  if (missingMethods.length > 0) {
    console.error(`  Missing methods (${missingMethods.length}):`);
    for (const item of missingMethods) {
      console.error(`    - ${item.apiPath}: ${item.missing.join(", ")} (${item.file})`);
    }
  }
  if (outOfSyncMirrors.length > 0) {
    console.error(
      `  Out-of-sync mirror files (${outOfSyncMirrors.join(", ")}). Run 'npm run openapi:sync'.`,
    );
  }
  process.exit(1);
}

console.log(
  `OpenAPI coverage OK: ${routeFiles.length} route handlers covered across ${Object.keys(paths).length} documented paths (${totalOperations} operations).`,
);
