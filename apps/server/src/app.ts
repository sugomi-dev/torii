import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { serveStatic } from "@hono/node-server/serve-static";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { type Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import type { Config } from "./platform/config.ts";
import { openDatabase } from "./platform/database.ts";
import { repositoriesOf } from "./repositories.ts";
import { router } from "./router.ts";
import { Torii } from "./torii.ts";

const LINK_MS = 2 * 60_000;
/** The longest browsers accept. */
const COOKIE_S = 400 * 24 * 3600;
const same = (a: string, b: string) => { const [x, y] = [Buffer.from(a), Buffer.from(b)]; return x.length === y.length && timingSafeEqual(x, y); };

/**
 * The panel and its API. Other programs and other users of this computer reach the port too, and so does any page open in
 * the browser, so it only answers who came through a link made with the key in the user's folder.
 */
export async function createApp(config: Config) {
  const { db, close } = await openDatabase(`${config.dataDir}/torii.db`, config.migrationsDir);
  const torii = new Torii(repositoriesOf(db), config);

  const panel = new URL(config.url);
  const hosts = new Set([panel.host, ...["torii.localhost", "localhost", "127.0.0.1"].map((name) => `${name}:${config.port}`)]);
  const origins = new Set([...hosts].map((host) => `http://${host}`));
  const session = createHmac("sha256", config.key).update("panel").digest("base64url");
  const links = new Map<string, number>();
  /** An address that opens the panel, once. */
  const link = () => {
    for (const [code, until] of links) if (until < Date.now()) links.delete(code);
    const code = randomBytes(24).toString("base64url");
    links.set(code, Date.now() + LINK_MS);
    return `${panel.origin}/enter?code=${code}`;
  };

  const app = new Hono();
  // A page elsewhere can make its own name point here, but it can't change what the browser says it asked for.
  app.use(async (c, next) => { if (!hosts.has(c.req.header("host") ?? "")) return c.text("Wrong address.", 403); await next(); });
  app.use(secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", "data:"], frameAncestors: ["'none'"] },
    strictTransportSecurity: false, referrerPolicy: "no-referrer",
  }));

  // For another `torii` on this computer, which opens this one instead of starting again.
  app.post("/link", (c) => (same(c.req.header("authorization") ?? "", `Bearer ${config.key}`) ? c.json({ url: link() }) : c.text("Wrong key.", 401)));
  app.get("/enter", (c) => {
    const code = c.req.query("code") ?? "";
    const until = links.get(code);
    links.delete(code);
    if (until && until > Date.now()) setCookie(c, "torii", session, { httpOnly: true, sameSite: "Lax", path: "/", maxAge: COOKIE_S });
    // Not only "/": browsers may still keep that page of a version that didn't tell them to ask again.
    return c.redirect("/?panel");
  });

  const mayAsk = (c: Context) => same(getCookie(c, "torii") ?? "", session);
  app.all("/trpc/*", (c) => {
    if (c.req.method !== "GET" && !origins.has(c.req.header("origin") ?? "")) return c.text("Wrong origin.", 403);
    const context = { me: mayAsk(c) ? torii : null };
    return fetchRequestHandler({ endpoint: "/trpc", req: c.req.raw, router, createContext: () => context });
  });
  // After an update, an old page would talk to a new engine. Only the files with a hash in the name never change.
  app.use("/*", async (c, next) => { await next(); c.header("cache-control", c.req.path.startsWith("/assets/") && c.res.ok ? "public, max-age=31536000, immutable" : "no-cache"); });
  app.use("/*", serveStatic({ root: config.panelDir }));

  await torii.talks.resume();
  await torii.executor.resume();
  return { app, torii, link, close };
}
