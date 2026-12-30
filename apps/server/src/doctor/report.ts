export type Level = "ok" | "warn" | "fail" | "info";
/** `fix`: what the user can do about it. */
export interface Check { level: Level; name: string; detail: string; fix?: string }

const MARK: Record<Level, string> = { ok: "✓", warn: "!", fail: "✗", info: "·" };

/**
 * Takes out of a text what is nobody else's business, because the user will send it to somebody. `names` are the ones known here:
 * repositories and accounts. Each becomes the same word everywhere, so that the text still makes sense.
 */
export function redact(text: string, home: string, names: { repos: string[]; accounts: string[] }): string {
  const swaps = [
    ...names.repos.map((name, i) => [name, `repository-${i + 1}`] as const),
    ...names.accounts.map((name, i) => [name, `account-${i + 1}`] as const),
  ].filter(([name]) => name.length > 1).sort(([a], [b]) => b.length - a.length);
  let clean = text.replaceAll(home, "~");
  clean = clean.replace(/\b(gh[a-z]_|github_pat_|sk-|xox[a-z]-)[\w-]{8,}/g, "[secret]").replace(/\b(Bearer|Basic) [\w.+/=-]{8,}/gi, "$1 [secret]").replace(/([?&](?:code|token|key)=)[^\s&]+/gi, "$1[secret]").replace(/(:\/\/)[^\s/@]+@/g, "$1[secret]@");
  clean = clean.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]");
  for (const [name, word] of swaps) clean = clean.replace(new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`, "gi"), word);
  // A repository that is not known here, such as one in an old line of the log.
  return clean.replace(/(github\.com\/|\/repos\/)(?!repository-)[\w-]+\/[\w.-]+/g, "$1[repository]");
}

export function reportOf(sections: { title: string; checks: Check[] }[], log: string[]): string {
  const lines = sections.flatMap(({ title, checks }) => ["", title, ...checks.flatMap((c) => [`  ${MARK[c.level]} ${c.name}: ${c.detail.replaceAll("\n", "\n      ")}`, ...(c.fix ? [`      → ${c.fix}`] : [])])]);
  return [...lines, ...(log.length ? ["", "The end of the log", ...log.map((l) => `  ${l}`)] : [])].join("\n").trim();
}
