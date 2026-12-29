import "@xyflow/react/dist/style.css";
import "./style.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { Trans, useTranslation } from "react-i18next";
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ENGINES, ENGINE_NAME, type Engine, type Thread } from "@torii/shared";
import { type AppState, type RunDetail, checkSignIn, client, isSignedOut, queryClient, startSignIn, useAppState, useOwner, useLogs, useRun, useServerEvents } from "./api.ts";
import { type Act, Decision, EngineSelect, FindingView, canRunAgain } from "./Decision.tsx";
import { ThreadView } from "./Threads.tsx";
import { Settings } from "./Settings.tsx";
import { Home } from "./Home.tsx";
import { FlowPage } from "./Flow.tsx";
import { locale, tr } from "./i18n.ts";
import { Graph, duration, graphHeight } from "./Graph.tsx";

const Logo = () => (
  <span className="logo"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 5q14 4 28 0v5H2zM5 14h22v4H5zM8 10h4v19H8zM20 10h4v19h-4z" /></svg>torii</span>
);

type SignInError = "owner" | "signin";

/** The user types a code on GitHub, and this page notices when it is done. */
function CodeSignIn({ fail }: { fail: (error: SignInError | null) => void }) {
  const { t } = useTranslation();
  const [started, setStarted] = useState<Awaited<ReturnType<typeof startSignIn>> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!started) return;
    let timer = 0;
    let gone = false;
    const wait = (seconds: number) => { timer = window.setTimeout(() => void check(seconds), seconds * 1000); };
    const check = async (seconds: number) => {
      // A connection that failed is worth another try.
      const answer = await checkSignIn().catch(() => ({ result: "pending" as const, interval: undefined }));
      if (gone) return;
      if (answer.result === "pending") wait(answer.interval ?? seconds);
      else if (answer.result === "ok") location.assign("/");
      else { setStarted(null); fail(answer.result); }
    };
    // One second more than GitHub asks for, because it punishes who comes early.
    wait(started.interval + 1);
    return () => { gone = true; clearTimeout(timer); };
  }, [started, fail]);
  const begin = async () => {
    setBusy(true);
    fail(null);
    try { setStarted(await startSignIn()); } catch { fail("signin"); }
    setBusy(false);
  };
  if (!started) return <button className="primary" disabled={busy} onClick={() => void begin()}>{t("welcome.signIn")}</button>;
  return (
    <div className="code">
      <p>{t("welcome.typeCode")}</p>
      <p className="row"><output>{started.code}</output><button className="quiet" onClick={() => void navigator.clipboard.writeText(started.code)}>{t("welcome.copy")}</button></p>
      <a className="button" href={started.url} target="_blank" rel="noreferrer">{t("welcome.openGitHub")}</a>
      <p className="soft small">{t("welcome.waiting")}</p>
    </div>
  );
}

function Welcome({ owner }: { owner: string }) {
  const { t } = useTranslation();
  const [error, setError] = useState<SignInError | null>(null);
  return (
    <main className="signin">
      <Logo />
      <p>{t("welcome.intro")}</p>
      {error && <p className="error">{t(`welcome.errors.${error}`)}</p>}
      <p><Trans i18nKey="welcome.about" values={{ owner }} components={{ b: <strong /> }} /></p>
      <ul className="permissions">
        <li>{t("welcome.canReview")}</li>
        <li>{t("welcome.canRead")}</li>
      </ul>
      <p>{t("welcome.choose")}</p>
      <CodeSignIn fail={setError} />
    </main>
  );
}

function NodePanel({ detail, nodeId, engines, act }: { detail: RunDetail; nodeId: string; engines: AppState["engines"]; act: Act }) {
  const { t } = useTranslation();
  const node = detail.run.flow.nodes.find((n) => n.id === nodeId)!;
  const state = detail.nodes.find((n) => n.nodeId === nodeId)!;
  const lines = useLogs(detail.run.id, nodeId);
  const o = state.output;
  const [starting, setStarting] = useState(false);
  const again = canRunAgain(detail, nodeId);
  const [picked, setPicked] = useState<Engine | null>(null);
  const ready = ENGINES.filter((e) => engines[e].ready);
  const free = ready.filter((e) => !engines[e].limited);
  const usable = free.length ? free : ready;
  const engine = picked ?? (usable.includes(node.engine!) ? node.engine! : usable[0]);
  return (
    <section className="panel">
      <div className="row panel-head">
        <h2>{tr(node.label)}</h2>
        {again && engine && (
          <>
            <button disabled={starting} onClick={async () => { setStarting(true); await act(() => client.run.rerun.mutate({ id: detail.run.id, node: nodeId, engine })); setStarting(false); }}>{t("step.runAgain")}</button>
            <label className="row">{t("step.with")} <EngineSelect engines={engines} value={engine} onChange={setPicked} /></label>
          </>
        )}
      </div>
      {again && (engine ? <p className="soft small">{node.type === "recheck" ? t("step.rechecks") : t("step.replaces", { step: tr(node.label) })}</p>
        : <p className="warning small">{t("step.noAI")} <a href="#settings">{t("common.openSettings")}</a></p>)}
      <p className="soft">
        {t(`status.${state.status}`)}
        {node.engine && ` · ${ENGINE_NAME[node.engine]}`}
        {state.startedAt && state.finishedAt ? ` · ${duration(state.startedAt, state.finishedAt)}` : ""}
        {o?.usage && ` · ${t("step.tokens", { n: (o.usage.inputTokens + o.usage.outputTokens).toLocaleString(locale()) })}`}
      </p>
      {state.error && <p className="error">{tr(state.error)}</p>}
      {node.type === "publish" && o?.url && <p><a href={o.url} target="_blank" rel="noreferrer">{t("common.openOnGitHub")}</a></p>}
      {node.type === "review" && o && (
        <div className="results">
          <p>{tr(o.summary)}</p>
          <div className="finding-grid">{o.findings.map((f: any, i: number) => <FindingView key={i} f={f} />)}</div>
        </div>
      )}
      {node.type === "recheck" && o && (
        <div className="results">
          {!o.threads.length && <p>{t("thread.none")}</p>}
          <div className="finding-grid">{o.threads.map((thread: Thread) => <ThreadView key={thread.id} t={thread} />)}</div>
        </div>
      )}
      <div className="aside">
        {node.prompt && <details><summary>{t("step.instructions")}</summary><p>{tr(node.prompt)}</p></details>}
        {lines.length > 0 && (
        <details open={state.status !== "done" || matchMedia("(min-width: 1300px)").matches} key={`${nodeId}-${state.status === "done"}`}>
          <summary>{t("step.log")}</summary>
          <ol className="log">{lines.map((l) => <li key={l.id} className={l.kind}><time>{new Date(l.at).toLocaleTimeString(locale())}</time><span>{l.kind === "info" || l.kind === "warn" ? tr(l.text) : l.text}</span></li>)}</ol>
        </details>
      )}
      </div>
    </section>
  );
}

function RunView({ id, state, act, start }: { id: string; state: AppState; act: Act; start: (repo: string, number: number) => void }) {
  const { t } = useTranslation();
  const { data: detail, error } = useRun(id);
  const [picked, setPicked] = useState<string | null>(null);
  if (!detail) return <main className="empty">{error ? <p className="error">{tr(error.message)}</p> : <p className="soft">{t("common.loading")}</p>}</main>;
  const { run, nodes } = detail;
  const { pull } = run;
  // Follow the action until the user picks a step.
  const follow = nodes.find((n) => n.status === "waiting") ?? nodes.find((n) => n.status === "running") ?? nodes.find((n) => n.status === "failed")
    ?? run.flow.nodes.map((n) => nodes.find((s) => s.nodeId === n.id)!).findLast((n) => n.status === "done") ?? nodes[0]!;
  const selected = picked ?? follow.nodeId;
  const isOpen = run.status === "running" || run.status === "waiting";
  return (
    <main>
      <div className="title">
        <div>
          <a className="soft" href={pull.url} target="_blank" rel="noreferrer">{pull.repo}#{pull.number}</a>
          <h1>{pull.title}</h1>
          <p className="soft small">{t("common.by", { author: pull.author })} · {pull.headSha.slice(0, 7)} · {detail.openThreads ? t("follow.waiting", { count: detail.openThreads }) : t(`status.${run.status}`)}</p>
          {detail.rounds.length > 1 && <p className="row small">{t("follow.rounds")} {detail.rounds.map((r, i) => <a key={r.id} href={`#${r.id}`} aria-current={r.id === id ? "page" : undefined} title={t(`status.${r.status}`)}>{i + 1}</a>)}</p>}
        </div>
        <div className="row">
          {isOpen ? <button className="quiet" onClick={() => void act(() => client.run.cancel.mutate({ id }))}>{t("run.cancel")}</button>
            : <button className="quiet" title={detail.openThreads ? t("follow.checkHint") : undefined} onClick={() => start(pull.repo, pull.number)}>{detail.openThreads ? t("follow.check") : t("run.again")}</button>}
          {detail.openThreads > 0 && <label title={t("auto.about")}><input type="checkbox" checked={!!detail.auto} onChange={(e) => { const on = e.target.checked; void act(() => client.run.setAuto.mutate({ id, on })); }} /> {t("auto.short")}</label>}
          {detail.openThreads > 0 && <button className="quiet" onClick={() => void act(() => client.run.stopFollowing.mutate({ id }))}>{t("follow.stop")}</button>}
          <a className="button neutral" href="#" title={t("run.closeHint")}>{t("run.close")}</a>
        </div>
      </div>
      {error && <p className="error">{tr(error.message)}</p>}
      <div className="graph" style={{ height: graphHeight(run.flow.nodes.filter((n) => n.engine).length) }}><Graph detail={detail} selected={selected} onSelect={setPicked} /></div>
      {run.flow.nodes.find((n) => n.id === selected)?.type === "approval"
        ? <Decision key={id} autopilot={state.autopilot} detail={detail} engines={state.engines} act={act} show={setPicked} />
        : <NodePanel key={selected} detail={detail} nodeId={selected} engines={state.engines} act={act} />}
    </main>
  );
}

/** A refused input comes as the validator's list of problems. */
function messageOf(e: unknown): string {
  const { message } = e as Error;
  try { return JSON.parse(message)[0].message; } catch { return message; }
}

function App() {
  const { t } = useTranslation();
  const { data: state, error } = useAppState();
  const owner = useOwner();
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

  if (isSignedOut(error) && owner) return <Welcome owner={owner} />;
  if (!state) return <main className="empty">{error && !isSignedOut(error) ? <p className="error">{tr(error.message)}</p> : <p className="soft">{t("common.loading")}</p>}</main>;
  const missing = ENGINES.filter((e) => !state.engines[e].ready);
  const limited = ENGINES.filter((e) => state.engines[e].limited);
  const settings = id === "settings";
  const flow = id === "flow";
  const review = settings || flow ? null : id;
  const todo = [
    state.installations?.length === 0 && t("common.noRepository"),
    ...limited.map((e) => t("common.outOfUsage", { name: ENGINE_NAME[e], detail: state.engines[e].limited })),
    missing.length > 0 && t("common.cantReview", { count: missing.length, names: new Intl.ListFormat(locale()).format(missing.map((e) => ENGINE_NAME[e])) }),
  ].filter(Boolean).join(" ");
  return (
    <div className={review ? "app" : "app wide"}>
      <header>
        <a href="#" className="home-link" aria-label={t("home.homeLink")}><Logo /></a>
        <div className="row">
          {ENGINES.map((e) => <span key={e} className="small"><i className={`dot ${state.engines[e].limited ? "waiting" : state.engines[e].ready ? "done" : "failed"}`} />{state.engines[e].limited ? t("common.noUsage", { name: ENGINE_NAME[e] }) : ENGINE_NAME[e]}{state.engines[e].ready ? "" : `: ${tr(state.engines[e].detail).toLowerCase()}`}</span>)}
          <span className="small soft">{state.login}</span>
          <a className="button quiet" href="#flow" aria-current={flow ? "page" : undefined}>{t("flow.title")}</a>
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
        {!settings && todo && <p className="setup">{todo} <a href="#settings">{t("common.openSettings")}</a></p>}
        {settings ? <Settings state={state} act={act} />
          : flow ? <FlowPage state={state} act={act} />
          : review ? <RunView key={review} id={review} state={state} act={act} start={start} />
          : <Home state={state} act={act} />}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<QueryClientProvider client={queryClient}><App /></QueryClientProvider>);
