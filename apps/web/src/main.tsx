import "@xyflow/react/dist/style.css";
import "./style.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ENGINES, ENGINE_NAME } from "@torii/shared";
import { type AppState, type RunDetail, type Setup, client, isSignedOut, queryClient, useAppState, useSetup, useLogs, useRun, useServerEvents } from "./api.ts";
import { type Act, Decision, FindingView } from "./Decision.tsx";
import { Graph, STATUS_TEXT, duration } from "./Graph.tsx";



const Logo = () => (
  <span className="logo"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 5q14 4 28 0v5H2zM5 14h22v4H5zM8 10h4v19H8zM20 10h4v19h-4z" /></svg>torii</span>
);

const ERRORS: Record<string, string> = {
  owner: "That GitHub user is not the owner of this Torii.",
  signin: "The sign-in did not finish. Try again.",
  app: "GitHub did not finish creating the app. Try again.",
};

function Welcome({ setup }: { setup: Setup }) {
  const error = ERRORS[new URLSearchParams(location.search).get("error") ?? ""];
  return (
    <main className="signin">
      <Logo />
      <p>Pull requests that ask for your review get one here first. You decide what goes to GitHub.</p>
      {error && <p className="error">{error}</p>}
      {setup ? (
        <form method="post" action={setup.action}>
          <p>First, create a GitHub App of your own. Sign in to GitHub as <strong>{setup.owner}</strong> and confirm. It can only:</p>
          <ul className="permissions">
            <li>read pull requests and post reviews</li>
            <li>read code, never change it</li>
          </ul>
          <p>You choose the repositories it can reach.</p>
          <input type="hidden" name="manifest" value={setup.manifest} />
          <button className="primary">Create the GitHub App</button>
        </form>
      ) : <a className="button" href="/auth/login">Sign in with GitHub</a>}
    </main>
  );
}

function Installations({ state }: { state: AppState }) {
  const list = state.installations;
  if (!list) return null;
  if (!list.length) return (
    <div className="setup">
      <p>Torii can't see any repository yet. Choose the ones it can reach. For an organization, one of its owners may have to approve.</p>
      <a className="button" href={state.installUrl}>Choose repositories</a>
    </div>
  );
  return (
    <details>
      <summary className="soft small">Can see {list.length === 1 ? list[0]!.account : `${list.length} accounts`}</summary>
      <ul>
        {list.map((i) => <li key={i.account} className="small"><a href={i.url} target="_blank" rel="noreferrer">{i.account}</a> <span className="soft">{i.suspended ? "suspended" : i.all ? "all repositories" : "chosen repositories"}</span></li>)}
        <li className="small"><a href={state.installUrl}>Add an account or organization</a></li>
      </ul>
    </details>
  );
}

function CodexSetup({ detail, act }: { detail: string; act: Act }) {
  const [url, setUrl] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>) => { setBusy(true); await act(work); setBusy(false); };
  const begin = () => {
    // Opened right on the click, or the browser would block it as a popup.
    const tab = window.open("about:blank", "_blank");
    void run(async () => {
      try {
        const login = await client.codexLogin.start.mutate();
        setUrl(login.url);
        if (tab) { tab.opener = null; tab.location.href = login.url; }
      } catch (e) { tab?.close(); throw e; }
    });
  };
  return (
    <div className="setup-item">
      <p>Codex: {detail.toLowerCase()}.</p>
      <button disabled={busy} onClick={begin}>{url ? "Start again" : "Sign in with ChatGPT"}</button>
      {url && (
        <form onSubmit={(e) => { e.preventDefault(); void run(() => client.codexLogin.finish.mutate({ address: address.trim() })); }}>
          <p>Finish on <a href={url} target="_blank" rel="noreferrer">the ChatGPT page</a>. This panel updates by itself.</p>
          <label htmlFor="address">Did it end on a page that doesn't load? Copy that page's address and paste it here:</label>
          <div className="row">
            <input id="address" type="url" required value={address} placeholder="http://127.0.0.1:1455/auth/callback?code=…" onChange={(e) => setAddress(e.target.value)} />
            <button disabled={busy || !address.trim()}>Finish</button>
          </div>
        </form>
      )}
    </div>
  );
}

function NodePanel({ detail, nodeId }: { detail: RunDetail; nodeId: string }) {
  const node = detail.run.flow.nodes.find((n) => n.id === nodeId)!;
  const state = detail.nodes.find((n) => n.nodeId === nodeId)!;
  const lines = useLogs(detail.run.id, nodeId);
  const o = state.output;
  return (
    <section className="panel">
      <h2>{node.label}</h2>
      <p className="soft">
        {STATUS_TEXT[state.status]}
        {node.engine && ` · ${ENGINE_NAME[node.engine]}`}
        {state.startedAt && state.finishedAt ? ` · ${duration(state.startedAt, state.finishedAt)}` : ""}
        {o?.usage && ` · ${(o.usage.inputTokens + o.usage.outputTokens).toLocaleString("en")} tokens`}
      </p>
      {state.error && <p className="error">{state.error}</p>}
      {node.type === "publish" && o?.url && <p><a href={o.url} target="_blank" rel="noreferrer">Open the review on GitHub</a></p>}
      {node.type === "review" && o && (
        <>
          <p>{o.summary}</p>
          {o.findings.map((f: any, i: number) => <FindingView key={i} f={f} />)}
        </>
      )}
      {node.prompt && <details><summary>Instructions</summary><p>{node.prompt}</p></details>}
      {lines.length > 0 && (
        <details open={state.status !== "done"} key={`${nodeId}-${state.status === "done"}`}>
          <summary>Log</summary>
          <ol className="log">{lines.map((l) => <li key={l.id} className={l.kind}><time>{new Date(l.at).toLocaleTimeString()}</time><span>{l.text}</span></li>)}</ol>
        </details>
      )}
    </section>
  );
}

function RunView({ id, state, act, start }: { id: string; state: AppState; act: Act; start: (repo: string, number: number) => void }) {
  const { data: detail, error } = useRun(id);
  const [picked, setPicked] = useState<string | null>(null);
  if (!detail) return <main className="empty">{error ? <p className="error">{error.message}</p> : <p className="soft">Loading…</p>}</main>;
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
          <p className="soft small">by {pull.author} · {pull.headSha.slice(0, 7)} · {STATUS_TEXT[run.status]}</p>
        </div>
        {isOpen ? <button className="quiet" onClick={() => void act(() => client.run.cancel.mutate({ id }))}>Cancel review</button>
          : <button onClick={() => start(pull.repo, pull.number)}>Review again</button>}
      </div>
      {error && <p className="error">{error.message}</p>}
      <div className="graph"><Graph detail={detail} selected={selected} onSelect={setPicked} /></div>
      {run.flow.nodes.find((n) => n.id === selected)?.type === "approval"
        ? <Decision key={id} detail={detail} engines={state.engines} act={act} />
        : <NodePanel detail={detail} nodeId={selected} />}
    </main>
  );
}

function App() {
  const { data: state, error } = useAppState();
  const setup = useSetup();
  useServerEvents(!!state);
  const [id, setId] = useState(location.hash.slice(1) || null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const read = () => { setId(location.hash.slice(1) || null); setNotice(null); };
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const act = useCallback<Act>(async (work) => {
    try { await work(); setNotice(null); return true; } catch (e) { setNotice((e as Error).message); return false; }
  }, []);
  const start = async (repo: string, number: number) => {
    try { location.hash = (await client.run.start.mutate({ repo, number })).id; } catch (e) { setNotice((e as Error).message); }
  };

  if (setup.data) return <Welcome setup={setup.data} />;
  if (isSignedOut(error)) return <Welcome setup={null} />;
  if (!state) return <main className="empty">{error ? <p className="error">{error.message}</p> : <p className="soft">Loading…</p>}</main>;
  const busy = (repo: string, number: number) => state.runs.some((r) => r.pull.repo === repo && r.pull.number === number && (r.status === "running" || r.status === "waiting"));
  const missing = ENGINES.filter((e) => !state.engines[e].ready);
  return (
    <div className="app">
      <header>
        <Logo />
        <div className="row">
          {ENGINES.map((e) => <span key={e} className="small"><i className={`dot ${state.engines[e].ready ? "done" : "failed"}`} />{ENGINE_NAME[e]}{state.engines[e].ready ? "" : `: ${state.engines[e].detail.toLowerCase()}`}</span>)}
          <span className="small soft">{state.login}</span>
          <button className="quiet" onClick={async () => { if (await act(() => client.logout.mutate())) location.reload(); }}>Sign out</button>
        </div>
      </header>
      <nav aria-label="Reviews">
        <div className="nav-title"><h2>Review requests</h2><button className="quiet" onClick={() => void act(() => client.checkNow.mutate())}>Check now</button></div>
        {state.poll.error && <p className="error small">{state.poll.error}</p>}
        {!state.pulls.length && <p className="soft small">{state.poll.lastAt ? "No pull requests. New requests start a review on their own." : "Checking GitHub…"}</p>}
        <ul>
          {state.pulls.map((p) => (
            <li key={`${p.repo}#${p.number}`} className="pull">
              <a href={p.url} target="_blank" rel="noreferrer"><span className="soft small">{p.repo}#{p.number}</span>{p.title}</a>
              {!busy(p.repo, p.number) && <button onClick={() => void start(p.repo, p.number)}>Review</button>}
            </li>
          ))}
        </ul>
        {!!state.installations?.length && <Installations state={state} />}
        <h2>Reviews</h2>
        {!state.runs.length && <p className="soft small">None yet.</p>}
        <ul>
          {state.runs.map((r) => (
            <li key={r.id}>
              <a className="run" href={`#${r.id}`} aria-current={r.id === id ? "page" : undefined}>
                <span className="soft small">{r.pull.repo}#{r.pull.number}</span>
                {r.pull.title}
                <span className="small"><i className={`dot ${r.status}`} />{STATUS_TEXT[r.status]}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="content">
        {notice && <p className="error notice" role="alert">{notice}</p>}
        {!state.installations?.length && <Installations state={state} />}
        {missing.length > 0 && (
          <details className="setup" open={missing.length === ENGINES.length}>
            <summary>{missing.map((e) => ENGINE_NAME[e]).join(" and ")} not ready</summary>
            {!state.engines.codex.ready && <CodexSetup detail={state.engines.codex.detail} act={act} />}
            {!state.engines.claude.ready && <p className="setup-item">Claude Code: {state.engines.claude.detail.toLowerCase()}. Set <code>ANTHROPIC_API_KEY</code> on the server, or run <code>docker compose exec claude claude /login</code> there. Then click Check now.</p>}
          </details>
        )}
        {id ? <RunView key={id} id={id} state={state} act={act} start={start} />
          : <main className="empty"><p className="soft">Pick a review to see its flow.</p></main>}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<QueryClientProvider client={queryClient}><App /></QueryClientProvider>);
