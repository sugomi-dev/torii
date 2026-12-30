import { ENGINES, ENGINE_NAME } from "@torii/shared";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Act } from "./common/act.ts";
import { client, isSignedOut, useAppState, useServerEvents } from "./common/api.ts";
import { locale, tr } from "./common/i18n.ts";
import { Logo } from "./common/Logo.tsx";
import { FlowPage } from "./flow/FlowPage.tsx";
import { Home } from "./inbox/Home.tsx";
import { Repositories } from "./knowledge/Repositories.tsx";
import { RunView } from "./reviews/RunView.tsx";
import { Settings } from "./settings/Settings.tsx";

/** A refused input comes as the validator's list of problems. */
function messageOf(e: unknown): string {
  const { message } = e as Error;
  try { return JSON.parse(message)[0].message; } catch { return message; }
}

export function App() {
  const { t } = useTranslation();
  const { data: state, error } = useAppState();
  useServerEvents(!!state);
  const [id, setId] = useState(location.hash.slice(1) || null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const read = () => { setId(location.hash.slice(1) || null); setNotice(null); };
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const act = useCallback<Act>(async (work) => {
    try { await work(); setNotice(null); return true; } catch (e) { setNotice(messageOf(e)); return false; }
  }, []);
  const start = async (repo: string, number: number) => {
    try { location.hash = (await client.run.start.mutate({ repo, number })).id; } catch (e) { setNotice(messageOf(e)); }
  };

  if (isSignedOut(error)) return <main className="empty"><Logo /><p>{t("common.closed")}</p><p><code>torii</code></p></main>;
  if (!state) return <main className="empty">{error ? <p className="error">{tr(error.message)}</p> : <p className="soft">{t("common.loading")}</p>}</main>;
  // One nobody chose is not missing.
  const used = ENGINES.filter((e) => state.engines[e].ready || Object.values(state.flows).some((f) => f.steps.some((s) => s.engine === e)));
  const missing = used.filter((e) => !state.engines[e].ready);
  const limited = ENGINES.filter((e) => state.engines[e].limited);
  const settings = id === "settings";
  const flow = id === "flow";
  const repos = id === "repos" || !!id?.startsWith("repos/");
  const review = id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
  const todo = [
    ...(["git", "gh"] as const).map((n) => !state.tools[n].ready && t("common.toolMissing", { name: n })),
    ...limited.map((e) => t("common.outOfUsage", { name: ENGINE_NAME[e], detail: state.engines[e].limited })),
    missing.length > 0 && t("common.cantReview", { count: missing.length, names: new Intl.ListFormat(locale()).format(missing.map((e) => ENGINE_NAME[e])) }),
  ].filter(Boolean).join(" ");
  return (
    <div className={review ? "app" : "app wide"}>
      <header>
        <a href="#" className="home-link" aria-label={t("home.homeLink")}><Logo /></a>
        <div className="row">
          {used.map((e) => <span key={e} className="small"><i className={`dot ${state.engines[e].limited ? "waiting" : state.engines[e].ready ? "done" : "failed"}`} />{state.engines[e].limited ? t("common.noUsage", { name: ENGINE_NAME[e] }) : ENGINE_NAME[e]}{state.engines[e].ready ? "" : `: ${tr(state.engines[e].detail).toLowerCase()}`}</span>)}
          <span className="small soft">{state.login}</span>
          <a className="button quiet" href="#flow" aria-current={flow ? "page" : undefined}>{t("flow.title")}</a>
          <a className="button quiet" href="#repos" aria-current={repos ? "page" : undefined}>{t("knowledge.title")}</a>
          <a className="button quiet" href="#settings" aria-current={settings ? "page" : undefined}>{t("settings.title")}</a>
        </div>
      </header>
      {review && <nav aria-label={t("home.title")}>
        <a className="small" href="#">{t("home.all")}</a>
        <h2>{t("home.title")}</h2>
        <ul>
          {state.runs.filter((r, i, all) => r.id === id || all.findIndex((x) => x.pull.repo === r.pull.repo && x.pull.number === r.pull.number) === i).map((r) => (
            <li key={r.id}>
              <a className="run" href={`#${r.id}`} aria-current={r.id === id ? "page" : undefined}>
                <span className="soft small">{r.pull.repo}#{r.pull.number}</span>
                {r.pull.title}
                <span className="small"><i className={`dot ${r.status}`} />{t(`status.${r.status}`)}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>}
      <div className="content">
        {notice && <p className="error notice" role="alert">{tr(notice)}</p>}
        {!settings && todo && (state.runs.length > 0 || id) && <p className="setup">{todo} <a href="#settings">{t("common.openSettings")}</a></p>}
        {settings ? <Settings state={state} act={act} />
          : flow ? <FlowPage state={state} act={act} />
          : repos ? <Repositories repo={id!.slice("repos/".length) || null} act={act} />
          : review ? <RunView key={review} id={review} state={state} act={act} start={start} />
          : <Home state={state} act={act} />}
      </div>
    </div>
  );
}
