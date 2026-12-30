import { existsSync, readFileSync } from "node:fs";
import { find, launch } from "./programs.ts";

/** Browsers that can open a page in a window of its own, without tabs or an address bar. */
const LINUX = ["google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "brave", "brave-browser", "microsoft-edge-stable", "vivaldi-stable"];
const MAC = ["Google Chrome", "Chromium", "Brave Browser", "Microsoft Edge"].map((name) => ({ name, path: `/Applications/${name}.app` }));
/** In WSL the browser is the one of Windows, which reaches what listens on localhost here. */
const WINDOWS = ["Program Files/Google/Chrome/Application/chrome.exe", "Program Files (x86)/Google/Chrome/Application/chrome.exe", "Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "Program Files/Microsoft/Edge/Application/msedge.exe"].map((p) => `/mnt/c/${p}`);

const inWsl = () => { try { return /microsoft/i.test(readFileSync("/proc/version", "utf8")); } catch { return false; } };

/** Shows an address in a window of its own, or in the usual browser. False when there is no way to open one. */
export async function openWindow(url: string): Promise<boolean> {
  if (process.platform === "darwin") {
    const app = MAC.find((a) => existsSync(a.path));
    return launch("/usr/bin/open", app ? ["-na", app.name, "--args", `--app=${url}`] : [url]);
  }
  if (inWsl()) for (const path of WINDOWS) if (existsSync(path) && (await launch(path, [`--app=${url}`]))) return true;
  for (const name of LINUX) { const path = await find(name); if (path && (await launch(path, [`--app=${url}`]))) return true; }
  const usual = await find("xdg-open");
  return usual !== null && launch(usual, [url]);
}
