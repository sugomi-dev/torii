import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Installed, everything is next to this file. In the repository, it is where each part builds it. */
const installed = existsSync(join(import.meta.dirname, "panel"));
const root = join(import.meta.dirname, "../../../..");

function defaultDataDir() {
  if (process.platform === "darwin") return join(homedir(), "Library/Application Support/torii");
  return join(process.env.XDG_DATA_HOME || join(homedir(), ".local/share"), "torii");
}

/** What proves that who asks can read the user's files. Made once, and readable only by the user. */
function ownKey(dataDir: string): string {
  const file = join(dataDir, "key");
  try { writeFileSync(file, randomBytes(32).toString("base64url"), { flag: "wx", mode: 0o600 }); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
  return readFileSync(file, "utf8").trim();
}

export function loadConfig() {
  const dataDir = process.env.TORII_DATA_DIR || defaultDataDir();
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const port = Number(process.env.TORII_PORT || 4117);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error("TORII_PORT must be a port number.");
  return {
    port,
    /**
     * Any name that ends in .localhost is this computer. With one of its own, the browser doesn't send the cookie of Torii to
     * whatever else is running on localhost.
     */
    url: process.env.TORII_PANEL_URL || `http://torii.localhost:${port}`,
    key: ownKey(dataDir),
    dataDir,
    /** What Torii says when it runs in the background. */
    logFile: join(dataDir, "torii.log"),
    workspacesDir: join(dataDir, "workspaces"),
    migrationsDir: installed ? join(import.meta.dirname, "migrations") : join(root, "apps/server/migrations"),
    panelDir: installed ? join(import.meta.dirname, "panel") : join(root, "apps/web/dist"),
    github: { webUrl: "https://github.com", apiUrl: "https://api.github.com" },
    pollSeconds: 60,
    /** How long a followed pull request has to be quiet before another round. */
    followQuietMs: 5 * 60_000,
    maxReviews: 2,
    reviewTimeoutMs: 20 * 60_000,
  };
}

export type Config = ReturnType<typeof loadConfig>;
