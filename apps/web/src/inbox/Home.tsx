import { useTranslation } from "react-i18next";
import { type ReactNode, useEffect, useState } from "react";
import { SEVERITIES } from "@torii/shared";
import type { Act } from "../common/act.ts";
import { type AppState, client } from "../common/api.ts";
import { locale, steps, tr } from "../common/i18n.ts";
import { Guide } from "./Guide.tsx";
import { ReviewLink } from "./ReviewLink.tsx";

type Run = AppState["runs"][number];
const FINISHED_SHOWN = 10;

function ago(at: number, now: number) {
  const relative = new Intl.RelativeTimeFormat(locale(), { numeric: "auto", style: "short" });
  const minutes = Math.round((at - now) / 60_000);
  if (minutes > -60) return relative.format(Math.min(0, minutes), "minute");
  return minutes > -60 * 24 ? relative.format(Math.round(minutes / 60), "hour") : relative.format(Math.round(minutes / 60 / 24), "day");
}

/** "2 high, 1 medium" */
function Severities({ severities }: { severities: string[] }) {
  const { t } = useTranslation();
  const parts = SEVERITIES.flatMap((s) => { const n = severities.filter((x) => x === s).length; return n ? [<span key={s} className={s}>{n} {t(`severity.${s}`)}</span>] : []; });
  return parts.length ? <span className="counts">{parts}</span> : <span className="soft">{t("home.noFindings")}</span>;
}

function Card({ run, now, open = 0, auto }: { run: Run; now: number; open?: number; auto?: boolean }) {
  const { t } = useTranslation();
  const working = run.steps.filter((s) => s.status === "running").map((s) => s.label);
  const failed = run.steps.filter((s) => s.status === "failed").map((s) => s.label);
  return (
    <a className={`card ${run.status}`} href={`#${run.id}`}>
      <span className="soft small">{run.pull.repo}#{run.pull.number}</span>
      <strong>{run.pull.title}</strong>
      <span className="soft small">{t("common.by", { author: run.pull.author })} · {ago(run.finishedAt ?? run.createdAt, now)}</span>
      <span className="steps" aria-hidden="true">{run.steps.map((s) => <i key={s.label} className={s.status} title={`${tr(s.label)}: ${t(`status.${s.status}`)}`} />)}</span>
      <span className="small">
        {run.status === "running" ? (working.length ? t("home.workingOn", { steps: steps(working) }) : t("home.starting")) : run.status === "waiting" ? <>{run.threads > 0 && <span className="row">{t("run.threads", { count: run.threads })}</span>}{(run.severities.length > 0 || !run.threads) && <Severities severities={run.severities} />}</> : open ? `${t("follow.open", { count: open })}${auto ? ` · ${t("auto.tag")}` : ""}` : t(`status.${run.status}`)}
      </span>
      {failed.length > 0 && <span className="small error">{t("home.failed", { count: failed.length, steps: steps(failed) })}</span>}
    </a>
  );
}

function Column({ title, name, total, empty, children, after }: { title: string; name: string; total: number; empty: string; children: ReactNode; after?: ReactNode }) {
  return (
    <section className={`column ${name}`}>
      <h2>{title} <span className="soft">{total}</span></h2>
      {total ? children : <p className="soft small">{empty}</p>}
      {after}
    </section>
  );
}

/** Every review at a glance, by what it needs. */
export function Home({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now());
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const running = state.runs.filter((r) => r.status === "running");
  const waiting = state.runs.filter((r) => r.status === "waiting");
  const same = (a: Run) => (b: Run) => a.pull.repo === b.pull.repo && a.pull.number === b.pull.number;
  // One card for each pull request: its earlier rounds are reached from the last one.
  const ended = state.runs.filter((r) => r.status !== "running" && r.status !== "waiting" && ![...running, ...waiting].some(same(r)));
  const following = state.follows.flatMap(({ runId, open, auto }) => ended.filter((r) => r.id === runId).map((run) => ({ run, open, auto })));
  const finished = ended.filter((r) => !following.some((f) => same(r)(f.run)) && ended.find(same(r)) === r);
  const requested = state.pulls.filter((p) => ![...running, ...waiting].some((r) => r.pull.repo === p.repo && r.pull.number === p.number));
  const once = async (what: string, work: () => Promise<unknown>) => { setBusy(what); await act(work); setBusy(null); };
  const first = !state.runs.length;
  if (first && !requested.length) return <main className="home">{state.poll.error && <p className="error">{tr(state.poll.error)}</p>}<Guide state={state} act={act} /></main>;
  return (
    <main className="home">
      {first && <Guide state={state} act={act} />}
      <div className="title">
        {first ? <h2>{t("home.title")}</h2> : <h1>{t("home.title")}</h1>}
        <div className="row">
          <span className="soft small">{state.poll.lastAt ? t("home.checked", { when: ago(state.poll.lastAt, now) }) : t("home.checking")}</span>
          <button className="quiet" disabled={!!busy} onClick={() => void once("poll", () => client.checkNow.mutate())}>{t("home.checkNow")}</button>
        </div>
      </div>
      {state.poll.error && <p className="error">{tr(state.poll.error)}</p>}
      <div className="board">
        <Column title={t("home.requested")} name="requested" total={requested.length} empty={t("home.requestedEmpty")} after={!first && <ReviewLink act={act} label={t("home.link")} />}>
          {requested.map((p) => {
            const key = `${p.repo}#${p.number}`;
            return (
              <div key={key} className="card">
                <a className="soft small" href={p.url} target="_blank" rel="noreferrer">{key}</a>
                <strong>{p.title}</strong>
                <span className="soft small">{t("common.by", { author: p.author })}</span>
                <button disabled={!!busy} onClick={() => void once(key, () => client.run.start.mutate({ repo: p.repo, number: p.number }))}>{busy === key ? t("home.starting") : t("home.review")}</button>
              </div>
            );
          })}
        </Column>
        <Column title={t("home.running")} name="running" total={running.length} empty={t("home.runningEmpty")}>{running.map((r) => <Card key={r.id} run={r} now={now} />)}</Column>
        <Column title={t("home.waiting")} name="waiting" total={waiting.length} empty={t("home.waitingEmpty")}>{waiting.map((r) => <Card key={r.id} run={r} now={now} />)}</Column>
        <Column title={t("home.following")} name="following" total={following.length} empty={t("home.followingEmpty")}>{following.map(({ run, open, auto }) => <Card key={run.id} run={run} now={now} open={open} auto={auto} />)}</Column>
        <Column title={t("home.finished")} name="finished" total={finished.length} empty={t("home.finishedEmpty")}>
          {(all ? finished : finished.slice(0, FINISHED_SHOWN)).map((r) => <Card key={r.id} run={r} now={now} />)}
          {!all && finished.length > FINISHED_SHOWN && <button className="quiet" onClick={() => setAll(true)}>{t("home.showMore", { n: finished.length - FINISHED_SHOWN })}</button>}
        </Column>
      </div>
    </main>
  );
}
