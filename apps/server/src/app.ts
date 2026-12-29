import { serveStatic } from "@hono/node-server/serve-static";
import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { createRouter } from "./router.ts";
import { Slots } from "./engines/slots.ts";
import { SignIn } from "./github/sign-in.ts";
import type { Config } from "./platform/config.ts";
import { connect, migrate } from "./platform/database.ts";
import { mailer } from "./platform/mail.ts";
import { randomToken, sha256 } from "./platform/secrets.ts";
import { repositoriesOf } from "./repositories.ts";
import { Workspaces } from "./reviews/workspaces.ts";
import { DrizzleSessionRepository, DrizzleUserRepository } from "./users/drizzle-repository.ts";
import { People } from "./users/people.ts";
import type { Person } from "./users/person.ts";

const SESSION_MS = 30 * 24 * 3600_000;

export async function createApp(config: Config) {
  await migrate(config.databaseUrl);
  const { db, close } = connect(config.databaseUrl);
  const sessions = new DrizzleSessionRepository(db);
  const signIn = new SignIn(config);
  const people = new People(new DrizzleUserRepository(db), sessions, (userId) => repositoriesOf(db, userId),
    { config, signIn, slots: new Slots(config.maxReviews), workspaces: new Workspaces(config.workspacesDir), sendMail: mailer(config.mail) });
  const router = createRouter({ config, people, sessions });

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
    const me = hash && (await people.ofSession(hash));
    return me ? { hash, me } : null;
  };

  const enter = async (c: Context, person: Person) => {
    const value = randomToken();
    await sessions.add(sha256(value), person.user.id, new Date(Date.now() + SESSION_MS));
    setCookie(c, "torii_session", value, { ...cookie, maxAge: SESSION_MS / 1000 });
    void person.poller.poll();
  };
  const fromPanel = (c: Context) => c.req.header("origin") === config.publicUrl;

  // The sign-in by code. The browser keeps what was started, and asks until the user is done on GitHub.
  app.post("/auth/code", async (c) => {
    if (!fromPanel(c)) return c.text("Wrong origin.", 403);
    try {
      const { pending, expiresIn, ...shown } = await signIn.start();
      setCookie(c, "torii_code", pending, { ...cookie, maxAge: expiresIn });
      return c.json(shown);
    } catch (e) {
      console.error("Could not start the sign-in:", e);
      return c.text("GitHub did not start the sign-in.", 502);
    }
  });
  app.post("/auth/code/check", async (c) => {
    if (!fromPanel(c)) return c.text("Wrong origin.", 403);
    const answer = await signIn.check(getCookie(c, "torii_code") ?? "");
    if (answer.result === "pending") return c.json(answer);
    deleteCookie(c, "torii_code", cookie);
    if (answer.result !== "ok") return c.json(answer);
    const person = await people.enter(answer);
    if (person) await enter(c, person);
    return c.json({ result: person ? "ok" : "uninvited" });
  });

  app.all("/trpc/*", async (c) => {
    if (c.req.method !== "GET" && !fromPanel(c)) return c.text("Wrong origin.", 403);
    const context = { session: await session(c) };
    return fetchRequestHandler({ endpoint: "/trpc", req: c.req.raw, router, createContext: () => context });
  });

  app.use("/*", serveStatic({ root: config.webDir }));

  await people.resume();
  return { app, people, close };
}
