import { spawn } from "node:child_process";

console.log("\n=======================================================");
console.log("  Launching Klick-pro 2-Tier Architecture");
console.log("  Backend  -> http://localhost:5000 (API & Server Dashboard)");
console.log("  Frontend -> http://localhost:3000 (User Website UI)");
console.log("=======================================================\n");

const backend = spawn(process.execPath, ["backend/server.mjs"], {
  stdio: ["inherit", "pipe", "pipe"],
  env: { ...process.env, PORT: "5000", IS_BACKEND: "true" },
});

backend.stdout.on("data", (data) => {
  process.stdout.write(`\x1b[36m[Backend:5000]\x1b[0m ${data}`);
});
backend.stderr.on("data", (data) => {
  process.stderr.write(`\x1b[31m[Backend:5000 ERROR]\x1b[0m ${data}`);
});

const frontend = spawn(process.execPath, ["frontend/server.mjs"], {
  stdio: ["inherit", "pipe", "pipe"],
  env: { ...process.env, PORT: "3000", IS_FRONTEND: "true" },
});

frontend.stdout.on("data", (data) => {
  process.stdout.write(`\x1b[32m[Frontend:3000]\x1b[0m ${data}`);
});
frontend.stderr.on("data", (data) => {
  process.stderr.write(`\x1b[31m[Frontend:3000 ERROR]\x1b[0m ${data}`);
});

function shutdown() {
  console.log("\nShutting down both Frontend & Backend...");
  if (!backend.killed) backend.kill("SIGTERM");
  if (!frontend.killed) frontend.kill("SIGTERM");
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
