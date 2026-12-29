import { mkdirSync } from "node:fs";
import { serveStatic } from "@hono/node-server/serve-static";
import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { sameSecret } from "@torii/shared/same-secret";
import { Accounts } from "./accounts.ts";
import { ClaudeKey } from "./claude-key.ts";
import type { Config } from "./config.ts";
import { Store } from "./db.ts";
import { Executor } from "./executor.ts";
import { Poller } from "./poller.ts";
import { createRouter } from "./router.ts";
import { Runners } from "./runner-client.ts";
import { randomToken, sha256 } from "./secrets.ts";
import { Workspaces } from "./workspace.ts";

const SESSION_MS = 30 * 24 * 3600_000;

export async function createApp(config: Config) {
  mkdirSync(config.workspacesDir, { recursive: true });
  const store = new Store(config.databaseUrl);
  await store.migrate();
  const claudeKey = new ClaudeKey(config, store);
  const runners = new Runners(config, claudeKey);

  const accounts = new Accounts(config, store);
  const executor = new Executor({ config, store, runners, workspaces: new Workspaces(config.workspacesDir), accounts });
  executor.setMaxListeners(0);
  const poller = new Poller(store, executor, accounts, config.includeTeams, config.followQuietMs);

  const router = createRouter({ config, store, executor, poller, runners, accounts, claudeKey });

  const app = new Hono();
  const secure = config.publicUrl.startsWith("https:");
  const cookie = { httpOnly: true, secure, sameSite: "Lax", path: "/" } as const;

  app.use(secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", "data:"], frameAncestors: ["'none'"] },
    strictTransportSecurity: secure ? "max-age=31536000" : false,
  }));

  const session = async (c: Context) => {
    const value = getCookie(c, "torii_session");
    const hash = value ? sha256(value) : null;
    return hash && (await store.hasSession(hash)) ? hash : null;
  };

  // Where GitHub comes back to after creating the app, and after installing it.
  app.get("/auth/app", async (c) => {
    const code = c.req.query("code");
    if (await accounts.ownApp()) return c.redirect("/");
    const result = code ? await accounts.createApp(code).catch((e) => { console.error("Could not create the GitHub App:", e); return "app"; }) : "app";
    return c.redirect(result === "ok" ? "/auth/login" : `/?error=${result}`);
  });
  app.get("/auth/installed", async (c) => {
    if (await session(c)) void poller.poll();
    return c.redirect("/");
  });

  const enter = async (c: Context) => {
    const value = randomToken();
    await store.addSession(sha256(value), new Date(Date.now() + SESSION_MS));
    setCookie(c, "torii_session", value, { ...cookie, maxAge: SESSION_MS / 1000 });
    void poller.poll();
  };
  const fromPanel = (c: Context) => c.req.header("origin") === config.publicUrl;

  // The sign-in by code. The browser keeps what was started, and asks until the user is done on GitHub.
  app.post("/auth/code", async (c) => {
    if (!fromPanel(c)) return c.text("Wrong origin.", 403);
    try {
      const { pending, expiresIn, ...shown } = await accounts.startCode();
      setCookie(c, "torii_code", pending, { ...cookie, maxAge: expiresIn });
      return c.json(shown);
    } catch (e) {
      console.error("Could not start the sign-in:", e);
      return c.text("GitHub did not start the sign-in.", 502);
    }
  });
  app.post("/auth/code/check", async (c) => {
    if (!fromPanel(c)) return c.text("Wrong origin.", 403);
    const answer = await accounts.checkCode(getCookie(c, "torii_code") ?? "");
    if (answer.result !== "pending") deleteCookie(c, "torii_code", cookie);
    if (answer.result === "ok") await enter(c);
    return c.json(answer);
  });

  app.get("/auth/login", async (c) => {
    const state = randomToken();
    const url = await accounts.signInUrl(state);
    if (!url) return c.redirect("/");
    setCookie(c, "torii_state", state, { ...cookie, maxAge: 600 });
    return c.redirect(url);
  });

  app.get("/auth/callback", async (c) => {
    const expected = getCookie(c, "torii_state");
    deleteCookie(c, "torii_state", cookie);
    const { state, code } = c.req.query();
    if (!expected || !state || !code || !sameSecret(expected, state)) return c.redirect("/?error=signin");
    const result = await accounts.signIn(code);
    if (result !== "ok") return c.redirect(`/?error=${result}`);
    await enter(c);
    return c.redirect("/");
  });

  app.all("/trpc/*", async (c) => {
    if (c.req.method !== "GET" && !fromPanel(c)) return c.text("Wrong origin.", 403);
    const context = { session: await session(c) };
    return fetchRequestHandler({ endpoint: "/trpc", req: c.req.raw, router, createContext: () => context });
  });

  app.use("/*", serveStatic({ root: config.webDir }));

  await executor.resume();
  return { app, store, accounts, executor, poller };
}
