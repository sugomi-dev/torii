import { copyFileSync, statSync, truncateSync } from "node:fs";
import { createServer } from "node:http";
import { getRequestListener } from "@hono/node-server";
import { createApp } from "./app.ts";
import type { Config } from "./platform/config.ts";
import { announce, leave } from "./platform/running.ts";

const LOG_BYTES = 2_000_000;

/** In the background, everything goes to a file. It says when each thing happened, and doesn't grow forever. */
export function writeLog(file: string) {
  try { if (statSync(file).size > LOG_BYTES) { copyFileSync(file, `${file}.old`); truncateSync(file); } } catch { /* there is none yet */ }
  for (const kind of ["log", "warn", "error"] as const) {
    const say = console[kind].bind(console);
    console[kind] = (...what: unknown[]) => say(new Date().toISOString(), ...what);
  }
}

/** The engine: looks for pull requests, reviews them, and serves the panel. Goes on until the process is told to stop. */
export async function startEngine(config: Config, version: string, background: boolean): Promise<{ link: () => string }> {
  // The port first: it is what keeps two of them from opening the same database.
  let answer: ReturnType<typeof getRequestListener> | null = null;
  const server = createServer((req, res) => { if (answer) void answer(req, res); else res.writeHead(503).end("Starting."); });
  await new Promise<void>((done, fail) => server.once("error", fail).listen(config.port, "127.0.0.1", done)).catch((e) => {
    console.error(e.code === "EADDRINUSE" ? `Port ${config.port} is being used by another program. Choose another one: TORII_PORT=4118 torii` : e.message);
    process.exit(1);
  });
  announce(config, { port: config.port, pid: process.pid, version, background });
  const { app, torii, link, close } = await createApp(config);
  answer = getRequestListener(app.fetch);

  const poll = () => void torii.poller.poll().catch((e) => console.error("Could not look for reviews:", e));
  poll();
  const timer = setInterval(poll, config.pollSeconds * 1000);

  let leaving = false;
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      if (leaving) return;
      leaving = true;
      clearInterval(timer);
      leave(config);
      torii.stop();
      server.close();
      // Let what was stopped settle, then leave even if the panel still holds its event stream.
      setTimeout(() => void close().finally(() => process.exit(0)), 500);
    });
  }
  return { link };
}
