import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { getRequestListener } from "@hono/node-server";
import { createApp } from "./app.ts";
import { type Config, loadConfig } from "./platform/config.ts";
import { openWindow } from "./platform/window.ts";

const HELP = `Torii reads the pull requests that wait for your review, with the gh, claude and codex of this computer.

  torii            starts it and opens the panel; if it is already running, only opens the panel
  torii --no-open  doesn't open a window, only shows the address
  torii --version
  torii --help

  TORII_PORT      port of the panel, only for this computer (4117)
  TORII_DATA_DIR  where the reviews and settings are kept
`;

const args = process.argv.slice(2);
const unknown = args.find((a) => !["--no-open", "--version", "--help"].includes(a));
if (unknown) { console.error(`Unknown option: ${unknown}\n\n${HELP}`); process.exit(2); }
if (args.includes("--help")) { console.log(HELP); process.exit(0); }
if (args.includes("--version")) { console.log(JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")).version); process.exit(0); }

async function show(url: string) {
  if (!args.includes("--no-open") && (await openWindow(url))) console.log("The panel is open in your browser.");
  else console.log(`Open this address. It works once, in the next 2 minutes:\n\n  ${url}\n\nFor another one, run torii again.`);
}

/** A link of the Torii that already runs with these files, or null when there is none. */
async function linkOfRunning(config: Config, file: string): Promise<string | null> {
  try {
    const { port } = JSON.parse(readFileSync(file, "utf8"));
    const response = await fetch(`http://127.0.0.1:${port}/link`, { method: "POST", headers: { authorization: `Bearer ${config.key}` }, signal: AbortSignal.timeout(5000) });
    return response.ok ? (await response.json() as { url: string }).url : null;
  } catch { return null; }
}

/** Who has the database open on another port. On this one, the port itself says it. */
function processOf(file: string, config: Config): number | null {
  try {
    const { port, pid } = JSON.parse(readFileSync(file, "utf8"));
    if (port === config.port) return null;
    process.kill(pid, 0);
    return pid;
  } catch { return null; }
}

const config = loadConfig();
const running = join(config.dataDir, "running.json");
const there = await linkOfRunning(config, running);
if (there) { await show(there); process.exit(0); }
const stuck = processOf(running, config);
if (stuck) { console.error(`Torii seems to be running already (process ${stuck}), but doesn't answer. Stop it, or delete ${running} if that is another program.`); process.exit(1); }

// The port first: it is what keeps two of them from opening the same database.
let answer: ReturnType<typeof getRequestListener> | null = null;
const server = createServer((req, res) => { if (answer) void answer(req, res); else res.writeHead(503).end("Starting."); });
await new Promise<void>((done, fail) => server.once("error", fail).listen(config.port, "127.0.0.1", done)).catch((e) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${config.port} is being used by another program. Choose another one: TORII_PORT=4118 torii` : e.message);
  process.exit(1);
});
writeFileSync(running, JSON.stringify({ port: config.port, pid: process.pid }));
const { app, torii, link, close } = await createApp(config);
answer = getRequestListener(app.fetch);

const poll = () => void torii.poller.poll().catch((e) => console.error("Could not look for reviews:", e));
poll();
const timer = setInterval(poll, config.pollSeconds * 1000);
console.log(`Torii is running. Keep this open, or press Ctrl+C to stop it.`);
await show(link());

let leaving = false;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => {
    if (leaving) return;
    leaving = true;
    clearInterval(timer);
    rmSync(running, { force: true });
    torii.stop();
    server.close();
    // Let what was stopped settle, then leave even if the panel still holds its event stream.
    setTimeout(() => void close().finally(() => process.exit(0)), 500);
  });
}
