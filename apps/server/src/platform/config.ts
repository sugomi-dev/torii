import { readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "../../../..");

/** NAME, or the content of the file in NAME_FILE, which is how Docker passes secrets. */
function required(name: string): string {
  const file = process.env[`${name}_FILE`];
  const value = file ? readFileSync(file, "utf8").trim() : process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

/** Both or none: an email server refuses a sender it doesn't know. */
function mail() {
  const { SMTP_URL: url, MAIL_FROM: from } = process.env;
  if (!url && !from) return null;
  if (!url || !from) throw new Error("SMTP_URL and MAIL_FROM go together. See .env.example.");
  return { url, from };
}

export function loadConfig() {
  const secretKey = required("SECRET_KEY");
  if (secretKey.length < 32) throw new Error("SECRET_KEY must have at least 32 characters.");
  return {
    port: Number(process.env.PORT ?? 3000),
    publicUrl: new URL(required("PUBLIC_URL")).origin,
    ownerLogin: required("OWNER_LOGIN"),
    secretKey,
    databaseUrl: required("DATABASE_URL"),
    workspacesDir: process.env.WORKSPACES_DIR ?? join(root, "data/workspaces"),
    // serveStatic wants a path relative to where the process started.
    webDir: relative(process.cwd(), join(root, "apps/web/dist")),
    github: {
      webUrl: process.env.GITHUB_WEB_URL ?? "https://github.com",
      apiUrl: process.env.GITHUB_API_URL ?? "https://api.github.com",
      /** "Torii by Sugomi" unless told otherwise. Both values are public. */
      app: { slug: process.env.GITHUB_APP_SLUG || "torii-by-sugomi", clientId: process.env.GITHUB_APP_CLIENT_ID || "Iv23liZU9WXKUl4B1ynd" },
    },
    openaiUrl: process.env.OPENAI_API_URL ?? "https://api.openai.com",
    openaiAuthUrl: process.env.OPENAI_AUTH_URL ?? "https://auth.openai.com",
    anthropicUrl: process.env.ANTHROPIC_API_URL ?? "https://api.anthropic.com",
    geminiUrl: process.env.GEMINI_API_URL ?? "https://generativelanguage.googleapis.com",
    runners: {
      claude: process.env.CLAUDE_RUNNER_URL ?? "http://127.0.0.1:4000",
      codex: process.env.CODEX_RUNNER_URL ?? "http://127.0.0.1:4000",
      gemini: process.env.GEMINI_RUNNER_URL ?? "http://127.0.0.1:4000",
    },
    runnerToken: required("RUNNER_TOKEN"),
    pollSeconds: Math.max(15, Number(process.env.POLL_SECONDS ?? 60)),
    /** How long a followed pull request has to be quiet before another round. */
    followQuietMs: Math.max(0, Number(process.env.FOLLOW_UP_MINUTES ?? 5)) * 60_000,
    includeTeams: process.env.INCLUDE_TEAM_REQUESTS === "true",
    maxReviews: Math.max(1, Number(process.env.MAX_CONCURRENT_REVIEWS ?? 2)),
    language: process.env.REVIEW_LANGUAGE || null,
    /** Null: no notices by email. */
    mail: mail(),
  };
}

export type Config = ReturnType<typeof loadConfig>;
