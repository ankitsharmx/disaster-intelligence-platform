import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");

const [, , modeArg = "citizen", actionArg = "dev", portArg] = process.argv;

const isMobile = modeArg === "mobile";
const portalMode = modeArg === "admin" ? "admin" : "citizen";
const defaultPort = portalMode === "admin" ? "3001" : "3000";
const port = portArg || process.env.PORT || defaultPort;

const env = {
  ...process.env,
  PORTAL_MODE: portalMode,
  NEXT_PUBLIC_PORTAL_MODE: portalMode,
  BUILD_TARGET: isMobile ? "mobile" : (process.env.BUILD_TARGET || "web"),
  PORT: String(port),
  NEXT_DIST_DIR: process.env.NEXT_DIST_DIR || (portalMode === "admin" ? ".next-admin" : ".next"),
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1",
  NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000",
};

const nextBin = path.join(frontendRoot, "node_modules", "next", "dist", "bin", "next");
const nextArgs = [nextBin, actionArg];
if (actionArg === "dev" || actionArg === "start") {
  nextArgs.push("-p", String(port));
}

const child = spawn(process.execPath, nextArgs, {
  cwd: frontendRoot,
  env,
  stdio: "inherit",
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
