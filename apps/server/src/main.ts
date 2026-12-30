import { readFileSync } from "node:fs";
import { join } from "node:path";
import { examine } from "./doctor/doctor.ts";
import { startEngine, writeLog } from "./engine.ts";
import { type Config, loadConfig } from "./platform/config.ts";
import { Refused } from "./platform/refused.ts";
import { announced, linkOf, whenReady } from "./platform/running.ts";
import { type Service, commandOf, inWsl, isActive, service, terminalOnly } from "./platform/service.ts";
import { update } from "./platform/update.ts";
import { openWindow } from "./platform/window.ts";

const HELP = `Torii reads the pull requests that wait for your review, with the gh, claude and codex of this computer.

  torii               opens the panel, and starts Torii if it is not running
  torii --no-open     doesn't open a window, only shows the address

  torii --activate    keeps Torii running in the background, also after a restart of the computer
  torii --deactivate  stops it, and doesn't start it by itself anymore
  torii update        installs the newest version, and starts it if Torii is on in the background
  torii doctor        looks for what is wrong, and writes a report to ask for help with

  torii --version
  torii --help

  TORII_PORT      port of the panel, only for this computer (4117)
  TORII_DATA_DIR  where the reviews and settings are kept
`;
const HELP_URL = "https://github.com/sugomi-dev/torii/issues/new";

const args = process.argv.slice(2);
const has = (name: string) => args.includes(`--${name}`) || args.includes(name);
const known = ["no-open", "version", "help", "activate", "deactivate", "update", "doctor", "background"].flatMap((n) => [`--${n}`, n]);
const unknown = args.find((a) => !known.includes(a));
const version: string = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")).version;

async function show(url: string) {
  if (!has("no-open") && (await openWindow(url))) console.log("The panel is open in your browser.");
  else console.log(`Open this address. It works once, in the next 2 minutes:\n\n  ${url}\n\nFor another one, run torii again.`);
}
const stuck = (what: string) => new Refused(`${what} To see what is wrong: torii doctor`);

async function activate() {
  const config = loadConfig();
  const running = announced(config);
  if (running && !running.background && (await linkOf(config, running))) throw new Refused("Torii is open in a terminal. Close it there with Ctrl+C, and run this again.");
  const when = await service().install(commandOf(config.logFile));
  if (!(await whenReady(config))) throw stuck("Torii was turned on, but doesn't answer.");
  console.log(`Torii is on in the background, and starts by itself ${when}.${inWsl() ? " It goes on while WSL is open." : ""}\n\n  torii               opens the panel\n  torii --deactivate  turns it off`);
  const lost = terminalOnly();
  if (lost.length) console.warn(`\n${lost.join(", ")} exist only in this terminal, and are not kept for the background. Sign in with the program itself instead.`);
}

async function deactivate() {
  const system = service();
  if (!isActive(system)) return console.log("Torii is not on in the background.");
  await system.uninstall();
  console.log("Torii is off, and doesn't start by itself anymore. Your reviews and settings are kept.");
}

async function upgrade() {
  const newest = await update(join(import.meta.dirname, ".."), version);
  if (!newest) console.log(`Torii ${version} is the newest version.`);
  const config = loadConfig();
  const running = announced(config);
  const system = service();
  const now = newest ?? version;
  // Also when it was npm that updated it, and the one in the background is still the old one.
  if (isActive(system) && (!running || (running.background && running.version !== now))) {
    if (!(await again(config, system))) throw stuck(`Torii ${now} is installed, but doesn't answer.`);
    return console.log(`Torii ${now} is on in the background. Reviews that were running go on.`);
  }
  if (running && running.version !== now) return console.log(`Torii ${now} is installed, but ${running.version} is still open in a terminal. Close it there with Ctrl+C, and run torii again.`);
  if (newest) console.log(`Torii ${newest} is installed.`);
}

async function doctor() {
  const { report, healthy } = await examine(loadConfig(), version);
  console.log(`${report}\n\n${healthy ? "Nothing here keeps Torii from working." : "Start with the lines marked ✗."}\nTo ask for help, paste this in ${HELP_URL}\nThe names of repositories and accounts were taken out, but read it before you send it.`);
  process.exitCode = healthy ? 0 : 1;
}

/** Starts the one in the background again, with the folders and variables of now. The link of the new one, or null when it doesn't answer. */
async function again(config: Config, system: Service) {
  const before = announced(config);
  await system.install(commandOf(config.logFile));
  for (let i = 0; i < 40; i++) {
    const now = announced(config);
    if (now && now.pid !== before?.pid) return whenReady(config);
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
}

async function open() {
  const config = loadConfig();
  const running = announced(config);
  const there = await linkOf(config, running);
  const system = service();
  if (isActive(system) && (!there || (running!.background && running!.version !== version))) {
    console.log(there ? "Torii was updated, so it starts again." : "Torii should be on in the background, so it starts again.");
    const link = await again(config, system);
    if (!link) throw stuck("It doesn't answer.");
    return show(link);
  }
  if (there) return show(there);
  // On the same port, the port itself says it.
  if (running && running.port !== config.port) throw stuck(`Torii seems to be running already (process ${running.pid}), but doesn't answer.`);
  const { link } = await startEngine(config, version, false);
  console.log("Torii is running. Keep this open, or press Ctrl+C to stop it. To keep it on in the background: torii --activate");
  await show(link());
}

/** What the system starts. */
async function background() {
  const config = loadConfig();
  writeLog(config.logFile);
  if (await linkOf(config)) { console.log("Another Torii is running with these files. Trying again later."); process.exit(1); }
  await startEngine(config, version, true);
  console.log(`Torii ${version} is on, on port ${config.port}.`);
}

if (unknown) { console.error(`Unknown option: ${unknown}\n\n${HELP}`); process.exit(2); }
try {
  if (has("help")) console.log(HELP);
  else if (has("version")) console.log(version);
  else if (has("doctor")) await doctor();
  else if (has("update")) await upgrade();
  else if (has("deactivate")) await deactivate();
  else if (has("activate")) await activate();
  else if (has("background")) await background();
  else await open();
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  console.error(e.message);
  process.exit(1);
}
