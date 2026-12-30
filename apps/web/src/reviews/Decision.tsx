import { type AutopilotStop, ENGINES, type Finding, type ReviewEvent } from "@torii/shared";
import { ruledOut } from "@torii/shared/flow";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Act } from "../common/act.ts";
import { type AppState, type RunDetail, client, useStale } from "../common/api.ts";
import { useDraft } from "../common/drafts.ts";
import { steps, tr } from "../common/i18n.ts";
import { Chat } from "./Chat.tsx";
import { FindingView } from "./FindingView.tsx";
import { RuledOutView } from "./RuledOutView.tsx";
import { ThreadView, useThreads } from "./Threads.tsx";

const EVENTS: ReviewEvent[] = ["REQUEST_CHANGES", "COMMENT", "APPROVE"];

/** A finished reviewer can run again until the decision is made. */
export function canRunAgain({ run, nodes }: RunDetail, nodeId: string) {
  const status = (id: string) => nodes.find((n) => n.nodeId === id)?.status;
  const merge = run.flow.nodes.find((n) => n.type === "merge")!;
  const node = run.flow.nodes.find((n) => n.id === nodeId);
  return node?.engine && node.type !== "study" && ["done", "failed"].includes(status(nodeId)!)
    && (run.status === "waiting" || (run.status === "running" && status(merge.id) === "pending"));
}

export function Decision({ detail, engines, autopilot, act, show }: { detail: RunDetail; autopilot: boolean; engines: AppState["engines"]; act: Act; show: (nodeId: string) => void }) {
  const { t } = useTranslation();
  const { run, nodes, own } = detail;
  const node = run.flow.nodes.find((n) => n.type === "approval")!;
  const state = nodes.find((n) => n.nodeId === node.id)!;
  const merge = nodes.find((n) => n.nodeId === run.flow.nodes.find((x) => x.type === "merge")!.id);
  const verify = run.flow.nodes.find((n) => n.type === "verify");
  const unchecked = verify && nodes.find((n) => n.nodeId === verify.id)?.status === "failed";
  const out = ruledOut(run.flow, nodes);
  const place = { runId: run.id, open: run.status === "running" || run.status === "waiting", pull: run.pull };
  const findings: Finding[] = state.output?.findings ?? [];
  const follow = !!run.follow;
  const [threads, editThread] = useThreads(run.id, state.output?.threads ?? []);
  const published = nodes.find((n) => n.output?.problems)?.output.problems as { kind: "reply" | "close"; title: string; url: string | null; error: string }[] | undefined;
  const decided = state.output?.decision;
  const open = state.status === "waiting";
  const url: string | undefined = nodes.find((n) => n.output?.url)?.output.url;
  const [left, setLeft] = useDraft(`${run.id} left`, new Set<string>());
  const [body, setBody] = useDraft(`${run.id} body`, "");
  const [picked, setPicked] = useDraft<ReviewEvent | null>(`${run.id} event`, null);
  const [sending, setSending] = useState(false);
  const [auto, setAuto] = useDraft<boolean>(`${run.id} auto`, detail.auto ?? autopilot);
  const [refused, setRefused] = useState(false);
  const stale = useStale(run.id, open) || (refused && open);
  const selected = findings.filter((f) => (decided ? decided.selected.includes(f.id) : !left.has(f.id)));
  const event: ReviewEvent = decided?.event ?? (own ? "COMMENT" : picked ?? (follow && !selected.length && threads.length && threads.every((t) => t.close) ? "APPROVE" : selected.some((f) => f.severity === "critical" || f.severity === "high") ? "REQUEST_CHANGES" : "COMMENT"));
  const [writing, setWriting] = useState(false);
  const decision = { id: run.id, event, body, selected: selected.map((f) => f.id), threads: threads.map(({ id, reply, close }) => ({ id, reply, close })) };
  const write = async () => {
    setWriting(true);
    await act(async () => setBody((await client.run.writeMessage.mutate(decision)).message));
    setWriting(false);
  };
  const publish = async (anyway: boolean) => {
    setSending(true);
    await act(async () => {
      const { stale } = await client.run.approve.mutate({ ...decision, auto, anyway });
      setRefused(stale);
    });
    setSending(false);
  };
  const last = detail.messages.at(-1);
  const editing = last?.status === "running";
  const changed = new Set(open ? last?.changes.filter((c) => !c.undone).map((c) => c.findingId) : []);

  const [closing, replying] = [threads.filter((t) => t.close).length, threads.filter((t) => t.reply.trim()).length];
  const empty = event !== "APPROVE" && !selected.length && !body.trim() && !(event === "COMMENT" && (closing || replying));

  return (
    <div className="decision">
      <section aria-label={t("decision.title")}>
        {stale && (
          <div className="stale" role="status">
            <p>{t("stale.text")}</p>
            <div className="row">
              <button disabled={sending} onClick={async () => { setSending(true); await act(async () => { location.hash = (await client.run.refresh.mutate({ id: run.id })).id; }); setSending(false); }}>{t("stale.refresh")}</button>
              {refused && <button className="quiet" disabled={sending || editing || empty} onClick={() => void publish(true)}>{t("stale.anyway")}</button>}
              <span className="soft small">{t("stale.hint")}</span>
            </div>
          </div>
        )}
        {open && state.output?.autopilot && <p className="warning">{t(`auto.stop.${state.output.autopilot as AutopilotStop}`)}</p>}
        {!follow && <h2>{t("decision.title")}</h2>}
        {state.error && <p className="error">{t("decision.notPosted")} {tr(state.error)}</p>}
        {merge?.output?.missing?.length > 0 && (
          <p className="warning">{t("decision.incomplete", { count: merge!.output.missing.length, steps: steps(merge!.output.missing) })} {run.flow.nodes.filter((n) => merge!.output.missing.includes(n.label)).map((n) => (
            <button key={n.id} className="link" onClick={() => show(n.id)}>{t(open ? "decision.seeWhyOrRun" : "decision.seeWhy")}{merge!.output.missing.length > 1 ? ` (${tr(n.label)})` : ""}</button>
          ))}</p>
        )}
        {unchecked && <p className="warning">{t("verify.failed")} <button className="link" onClick={() => show(verify.id)}>{t(open ? "decision.seeWhyOrRun" : "decision.seeWhy")}</button></p>}
        {merge?.output?.again && run.status === "running" && <p className="soft">{t("decision.runningAgain", { steps: steps(run.flow.nodes.filter((n) => merge.output.again.includes(n.id)).map((n) => n.label)) })}</p>}
        {threads.length > 0 && <h2>{t("thread.title")}</h2>}
        {threads.length > 0 && (
          <ul className="findings threads">
            {threads.map((thread) => <li key={thread.id}><ThreadView t={thread} changed={changed.has(thread.id)} edit={open ? (change) => editThread(thread.id, change) : undefined} /></li>)}
          </ul>
        )}
        {follow && <h2>{t("thread.newProblems")}</h2>}
        {!findings.length && <p className="soft">{merge?.output?.missing?.length ? t("decision.nothingPartial") : out.length ? t("verify.allOut") : t("decision.nothing")}</p>}
        <ul className="findings">
          {findings.map((f) => (
            <li key={f.id}>
              <input type="checkbox" aria-label={t("finding.include", { title: f.title })} checked={selected.includes(f)} disabled={!open}
                onChange={() => setLeft((s) => { const next = new Set(s); if (!next.delete(f.id)) next.add(f.id); return next; })} />
              <FindingView f={f} changed={changed.has(f.id)} place={place} />
            </li>
          ))}
        </ul>
        {out.length > 0 && (
          <details className="ruled-out-list">
            <summary>{t("verify.title", { count: out.length })}</summary>
            <p className="soft small">{t("verify.about")}</p>
            <ul className="findings">
              {out.map((f) => <li key={f.id}><RuledOutView f={f} place={place} restore={open && !editing ? () => void act(() => client.run.restore.mutate({ id: run.id, finding: f.id })) : undefined} /></li>)}
            </ul>
          </details>
        )}
      </section>
      <div className="side">
        {open ? (
          <form className="publish" onSubmit={(e) => {
            e.preventDefault();
            void publish(false);
          }}>
            <div className="section-head">
              <label htmlFor="body">{t("decision.message")}</label>
              <button type="button" className="quiet" title={t("decision.writeHint")} disabled={writing || sending || editing || !ENGINES.some((e) => engines[e].ready)} onClick={() => void write()}>{writing ? t("decision.writing") : body.trim() ? t("decision.improve") : t("decision.write")}</button>
            </div>
            <textarea id="body" rows={3} value={body} disabled={writing} onChange={(e) => setBody(e.target.value)} />
            <fieldset>
              <legend className="soft small">{own ? t("decision.own") : t("decision.reviewAs")}</legend>
              {EVENTS.map((value) => (
                <label key={value}><input type="radio" name="event" checked={event === value} disabled={own && value !== "COMMENT"} onChange={() => setPicked(value)} /> {t(`decision.event.${value}`)}</label>
              ))}
            </fieldset>
            {threads.length > 0 && <p className="soft small">{t("thread.summary", { closing, replying, open: threads.length - closing })}</p>}
            {event !== "APPROVE" && <label className="auto"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /><span>{t("auto.label")}<span className="soft small">{t("auto.about")}</span></span></label>}
            {editing && <p className="soft small">{t("decision.editing")}</p>}
            <div className="row">
              <button className="primary" disabled={empty || sending || editing || writing}>{selected.length ? t("decision.publishWith", { action: t(`decision.publish.${event}`), n: selected.length }) : t(`decision.publish.${event}`)}</button>
              <button type="button" className="quiet" onClick={() => void act(() => client.run.discard.mutate({ id: run.id }))}>{t("decision.discard")}</button>
            </div>
          </form>
        ) : decided && <>{!!published?.length && (
          <div className="warning">
            <p>{t("thread.problems")}</p>
            <ul>{published.map((p) => <li key={p.kind + p.title}>{t(`thread.problem.${p.kind}`)}: {p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.title}</a> : p.title}</li>)}</ul>
          </div>
        )}<p className="soft">{decided.auto?.decided && `${t("auto.decided")} `}{t("decision.chose", { event: t(`decision.event.${event}`).toLowerCase(), n: selected.length, total: findings.length })}{url && <> <a href={url} target="_blank" rel="noreferrer">{t("common.openOnGitHub")}</a></>}</p></>}
        <Chat detail={detail} engines={engines} open={open} act={act} />
      </div>
    </div>
  );
}
