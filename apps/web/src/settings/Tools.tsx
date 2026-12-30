import { ENGINES, type ToolConfig, type ToolName, type ToolState } from "@torii/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { type AppState, client } from "../common/api.ts";
import { tr } from "../common/i18n.ts";

const NAME: Record<ToolName, string> = { git: "git", gh: "GitHub CLI", claude: "Claude Code", codex: "Codex" };
/** What to do when one is missing. */
const HELP: Record<ToolName, { page: string; signIn?: string }> = {
  git: { page: "https://git-scm.com/downloads" },
  gh: { page: "https://cli.github.com", signIn: "gh auth login" },
  claude: { page: "https://code.claude.com/docs/en/setup", signIn: "claude auth login" },
  codex: { page: "https://developers.openai.com/codex/cli", signIn: "codex login" },
};
const FIELDS: Record<ToolName, (keyof ToolConfig)[]> = { git: ["path"], gh: ["account", "path", "folder"], claude: ["model", "path", "folder"], codex: ["model", "path", "folder"] };
const FOLDER: Partial<Record<ToolName, string>> = { gh: "~/.config/gh", claude: "~/.claude", codex: "~/.codex" };

function Form({ tool, act }: { tool: ToolState; act: Act }) {
  const { t } = useTranslation();
  const { name, config } = tool;
  const [draft, setDraft] = useState<ToolConfig>(config);
  const [busy, run] = useBusy(act);
  const changed = FIELDS[name].some((f) => (draft[f] ?? "").trim() !== (config[f] ?? ""));
  const hint: Record<keyof ToolConfig, string> = { path: tool.path ?? "", folder: FOLDER[name] ?? "", account: "", model: t("settings.tools.modelDefault") };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void run(() => client.tools.configure.mutate({ name, config: draft })); }}>
      {FIELDS[name].map((field) => {
        const id = `${name}-${field}`;
        const change = (value: string) => setDraft({ ...draft, [field]: value });
        return (
          <div key={field}>
            <label htmlFor={id}>{t(`settings.tools.${field}`)}</label>
            {field === "account" ? (
              <select id={id} value={draft.account ?? ""} disabled={busy} onChange={(e) => change(e.target.value)}>
                <option value="">{t("settings.tools.accountActive")}</option>
                {[...new Set([...tool.accounts, ...(config.account ? [config.account] : [])])].map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            ) : <input id={id} type="text" autoComplete="off" spellCheck={false} value={draft[field] ?? ""} placeholder={hint[field]} disabled={busy} onChange={(e) => change(e.target.value)} />}
          </div>
        );
      })}
      <div className="row"><button disabled={busy || !changed}>{t("settings.tools.save")}</button></div>
    </form>
  );
}

function Tool({ tool, limited, act }: { tool: ToolState; limited: string | null; act: Act }) {
  const { t } = useTranslation();
  const [busy, run] = useBusy(act);
  const [result, setResult] = useState<string | null>(null);
  const { name, path, version, ready, account } = tool;
  const isAi = (ENGINES as readonly string[]).includes(name);
  const test = () => { setResult(null); void run(async () => setResult((await client.tools.test.mutate({ name })).message)); };
  return (
    <section className="tool">
      <div className="section-head">
        <h2>{NAME[name]}</h2>
        <span className="small"><i className={`dot ${limited ? "waiting" : ready ? "done" : "failed"}`} />{limited ? t("settings.tools.limited") : tr(tool.detail)}</span>
      </div>
      <p className="soft">{t(`settings.tools.about.${name}`)}</p>
      {path && <p className="small"><code>{path}</code>{version && <> · {version}</>}{account && <> · {account}</>}</p>}
      {limited && <p className="warning">{limited}</p>}
      {!path && <p>{t("settings.tools.missing")} <a href={HELP[name].page} target="_blank" rel="noreferrer">{t("settings.tools.install")}</a></p>}
      {path && !ready && HELP[name].signIn && <p>{t("settings.tools.signIn")} <code>{HELP[name].signIn}</code></p>}
      {ready && <div className="row"><button className="quiet" disabled={busy} onClick={test}>{busy ? t("settings.tools.testing") : t("settings.tools.test")}</button>{isAi && <span className="soft small">{t("settings.tools.testCost")}</span>}</div>}
      {result && <p role="status">{tr(result)}</p>}
      <details>
        <summary className="soft">{t("settings.tools.configure")}</summary>
        <Form key={JSON.stringify(tool.config)} tool={tool} act={act} />
      </details>
    </section>
  );
}

/** The programs of this computer that Torii works with. */
export function Tools({ names, state, act }: { names: ToolName[]; state: AppState; act: Act }) {
  return names.map((name) => <Tool key={name} tool={state.tools[name]} limited={name === "claude" || name === "codex" ? state.engines[name].limited : null} act={act} />);
}
