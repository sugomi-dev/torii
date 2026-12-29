import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import { type AutopilotStop, type ChatMessage, ENGINES, ENGINE_NAME, type Engine, type Finding, type ReviewEvent } from "@torii/shared";
import { type AppState, type RunDetail, client, useStale } from "./api.ts";
import { useDraft } from "./drafts.ts";
import { steps, tr } from "./i18n.ts";
import { ThreadView, useThreads } from "./Threads.tsx";

export function FindingView({ f, changed }: { f: Pick<Finding, "path" | "line" | "severity" | "title" | "body"> & Partial<Finding>; changed?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="finding">
      <div className="finding-head">
        <span className={`severity ${f.severity}`}>{t(`severity.${f.severity}`)}</span>
        {f.id && <span className="soft small">{f.id}</span>}
        <strong>{f.title}</strong>
        {changed && <span className="changed small">{t("finding.changed")}</span>}
      </div>
      {f.path && <code>{f.path}{f.line ? `:${f.line}` : ""}</code>}
      <p>{f.body}</p>
      {f.source && <p className="soft small">{t("finding.by", { source: f.source.split(", ").map(tr).join(", ") })}{f.inline === false ? `. ${t("finding.notInline")}` : ""}</p>}
    </div>
  );
}

/** What the AI did to the list in one answer. */
function Changes({ message, open, undo }: { message: ChatMessage; open: boolean; undo: (changeId?: string) => void }) {
  const { t } = useTranslation();
  const { changes } = message;
  if (!changes.length) return null;
  return (
    <div className="changes">
      <ul>
        {changes.map((c) => {
          const f = (c.after ?? c.before)!;
          const moved = c.action === "thread" ? c.before.verdict !== c.after.verdict && [t(`thread.verdict.${c.before.verdict ?? "unchecked"}`), t(`thread.verdict.${c.after.verdict ?? "unchecked"}`)]
            : c.before && c.after && c.before.severity !== c.after.severity && [t(`severity.${c.before.severity}`), t(`severity.${c.after.severity}`)];
          return (
            <li key={c.id} className={c.undone ? "undone" : ""}>
              <div className="row">
                <span className="change-text"><span className="soft">{t(`chat.action.${c.action}`)} {c.findingId}:</span> {f.title}{moved && <span className="soft"> ({moved.join(" → ")})</span>}</span>
                {c.undone ? <span className="soft small">{t("chat.undone")}</span>
                  : open && <button className="link small" aria-label={t("chat.undoLabel", { title: f.title })} onClick={() => undo(c.id)}>{t("chat.undo")}</button>}
              </div>
              {c.before && <details><summary className="soft small">{t("chat.before")}</summary>{c.action === "thread" ? <ThreadView t={c.before} /> : <FindingView f={{ ...c.before, source: undefined }} />}</details>}
            </li>
          );
        })}
      </ul>
      {open && changes.filter((c) => !c.undone).length > 1 && <button className="quiet" onClick={() => undo()}>{t("chat.undoAll")}</button>}
    </div>
  );
}

/** Only the connected ones can be picked. */
export function EngineSelect({ id, label, engines, value, onChange, disabled }: { id?: string; label?: string; engines: AppState["engines"]; value: Engine; onChange: (engine: Engine) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <select id={id} aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Engine)}>
      {ENGINES.map((e) => <option key={e} value={e} disabled={!engines[e].ready}>{engines[e].limited ? t("common.noUsage", { name: ENGINE_NAME[e] }) : engines[e].ready ? ENGINE_NAME[e] : t("common.notConnected", { name: ENGINE_NAME[e] })}</option>)}
    </select>
  );
}

function Chat({ detail, engines, open, act }: { detail: RunDetail; engines: AppState["engines"]; open: boolean; act: Act }) {
  const { t } = useTranslation();
  const { run, messages } = detail;
  const [text, setText] = useDraft(`${run.id} chat`, "");
  const [engine, setEngine] = useState<Engine>(ENGINES.find((e) => engines[e].ready && !engines[e].limited) ?? ENGINES.find((e) => engines[e].ready) ?? "claude");
  const list = useRef<HTMLDivElement>(null);
  const last = messages.at(-1);
  const busy = last?.status === "running";
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [last?.id, last?.status]);

  const send = async () => {
    if (!text.trim() || busy) return;
    if (await act(() => client.chat.send.mutate({ id: run.id, engine, text }))) setText("");
  };
  const view = (m: ChatMessage) => (
    <div key={m.id} className={`message ${m.role} ${m.status}`}>
      <span className="soft small">{m.role === "user" ? t("chat.you") : ENGINE_NAME[m.engine]}</span>
      <p>{m.status === "running" ? t("chat.thinking") : m.status === "failed" ? tr(m.text) : m.text}</p>
      <Changes message={m} open={open && !busy} undo={(changeId) => void act(() => client.chat.undo.mutate({ id: run.id, messageId: m.id, changeId }))} />
    </div>
  );
  return (
    <section className="chat" aria-label={t("chat.title")}>
      <h2>{t("chat.title")}</h2>
      <div ref={list} className="messages" aria-live="polite">
        {!messages.length && <p className="soft">{open ? t("chat.hint") : t("chat.none")}</p>}
        {messages.map(view)}
      </div>
      {open && (
        <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <textarea aria-label={t("chat.message")} rows={3} value={text} placeholder={t("chat.placeholder")} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
          <div className="row">
            <EngineSelect label={t("chat.who")} engines={engines} value={engine} onChange={setEngine} />
            {busy ? <button type="button" className="quiet" onClick={() => void act(() => client.chat.stop.mutate({ id: run.id }))}>{t("chat.stop")}</button>
              : <button disabled={!text.trim() || !engines[engine].ready}>{t("chat.send")}</button>}
          </div>
        </form>
      )}
    </section>
  );
}

/** Runs a mutation and shows its error, if any. True when it worked. */
export type Act = (work: () => Promise<unknown>) => Promise<boolean>;
const EVENTS: ReviewEvent[] = ["REQUEST_CHANGES", "COMMENT", "APPROVE"];

/** A finished reviewer can run again until the decision is made. */
export function canRunAgain({ run, nodes }: RunDetail, nodeId: string) {
  const status = (id: string) => nodes.find((n) => n.nodeId === id)?.status;
  const approval = run.flow.nodes.find((n) => n.type === "approval")!;
  return run.flow.nodes.find((n) => n.id === nodeId)?.engine && ["done", "failed"].includes(status(nodeId)!)
    && (run.status === "waiting" || (run.status === "running" && status(approval.id) === "pending"));
}

export function Decision({ detail, engines, autopilot, act, show }: { detail: RunDetail; autopilot: boolean; engines: AppState["engines"]; act: Act; show: (nodeId: string) => void }) {
  const { t } = useTranslation();
  const { run, nodes, own } = detail;
  const node = run.flow.nodes.find((n) => n.type === "approval")!;
  const state = nodes.find((n) => n.nodeId === node.id)!;
  const merge = nodes.find((n) => run.flow.edges.some((e) => e.from === n.nodeId && e.to === node.id));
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
        {merge?.output?.again && run.status === "running" && <p className="soft">{t("decision.runningAgain", { steps: steps(run.flow.nodes.filter((n) => merge.output.again.includes(n.id)).map((n) => n.label)) })}</p>}
        {threads.length > 0 && <h2>{t("thread.title")}</h2>}
        {threads.length > 0 && (
          <ul className="findings threads">
            {threads.map((thread) => <li key={thread.id}><ThreadView t={thread} changed={changed.has(thread.id)} edit={open ? (change) => editThread(thread.id, change) : undefined} /></li>)}
          </ul>
        )}
        {follow && <h2>{t("thread.newProblems")}</h2>}
        {!findings.length && <p className="soft">{merge?.output?.missing?.length ? t("decision.nothingPartial") : t("decision.nothing")}</p>}
        <ul className="findings">
          {findings.map((f) => (
            <li key={f.id}>
              <input type="checkbox" aria-label={t("finding.include", { title: f.title })} checked={selected.includes(f)} disabled={!open}
                onChange={() => setLeft((s) => { const next = new Set(s); if (!next.delete(f.id)) next.add(f.id); return next; })} />
              <FindingView f={f} changed={changed.has(f.id)} />
            </li>
          ))}
        </ul>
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
