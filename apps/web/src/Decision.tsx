import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import { type ChatMessage, ENGINES, ENGINE_NAME, type Engine, type Finding, type ReviewEvent } from "@torii/shared";
import { type AppState, type RunDetail, client } from "./api.ts";
import { steps, tr } from "./i18n.ts";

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
          const moved = c.before && c.after && c.before.severity !== c.after.severity;
          return (
            <li key={c.id} className={c.undone ? "undone" : ""}>
              <div className="row">
                <span className="change-text"><span className="soft">{t(`chat.action.${c.action}`)} {c.findingId}:</span> {f.title}{moved && <span className="soft"> ({t(`severity.${c.before!.severity}`)} → {t(`severity.${c.after!.severity}`)})</span>}</span>
                {c.undone ? <span className="soft small">{t("chat.undone")}</span>
                  : open && <button className="link small" aria-label={t("chat.undoLabel", { title: f.title })} onClick={() => undo(c.id)}>{t("chat.undo")}</button>}
              </div>
              {c.before && <details><summary className="soft small">{t("chat.before")}</summary><FindingView f={{ ...c.before, source: undefined }} /></details>}
            </li>
          );
        })}
      </ul>
      {open && changes.filter((c) => !c.undone).length > 1 && <button className="quiet" onClick={() => undo()}>{t("chat.undoAll")}</button>}
    </div>
  );
}

/** Survives leaving the review and coming back, until the page is reloaded. */
const drafts = new Map<string, unknown>();
function useDraft<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => (drafts.has(key) ? (drafts.get(key) as T) : initial));
  useEffect(() => { drafts.set(key, value); }, [key, value]);
  return [value, setValue] as const;
}

/** Only the connected ones can be picked. */
export function EngineSelect({ label, engines, value, onChange, disabled }: { label?: string; engines: AppState["engines"]; value: Engine; onChange: (engine: Engine) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <select aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Engine)}>
      {ENGINES.map((e) => <option key={e} value={e} disabled={!engines[e].ready}>{engines[e].ready ? ENGINE_NAME[e] : t("common.notConnected", { name: ENGINE_NAME[e] })}</option>)}
    </select>
  );
}

function Chat({ detail, engines, open, act }: { detail: RunDetail; engines: AppState["engines"]; open: boolean; act: Act }) {
  const { t } = useTranslation();
  const { run, messages } = detail;
  const [text, setText] = useDraft(`${run.id} chat`, "");
  const [engine, setEngine] = useState<Engine>(ENGINES.find((e) => engines[e].ready) ?? "claude");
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
  return run.flow.nodes.find((n) => n.id === nodeId)?.type === "review" && ["done", "failed"].includes(status(nodeId)!)
    && (run.status === "waiting" || (run.status === "running" && status(approval.id) === "pending"));
}

export function Decision({ detail, engines, act, show }: { detail: RunDetail; engines: AppState["engines"]; act: Act; show: (nodeId: string) => void }) {
  const { t } = useTranslation();
  const { run, nodes, own } = detail;
  const node = run.flow.nodes.find((n) => n.type === "approval")!;
  const state = nodes.find((n) => n.nodeId === node.id)!;
  const merge = nodes.find((n) => run.flow.edges.some((e) => e.from === n.nodeId && e.to === node.id));
  const findings: Finding[] = state.output?.findings ?? [];
  const decided = state.output?.decision;
  const open = state.status === "waiting";
  const url: string | undefined = nodes.find((n) => n.output?.url)?.output.url;
  const [left, setLeft] = useDraft(`${run.id} left`, new Set<string>());
  const [body, setBody] = useDraft(`${run.id} body`, "");
  const [picked, setPicked] = useDraft<ReviewEvent | null>(`${run.id} event`, null);
  const [sending, setSending] = useState(false);
  const last = detail.messages.at(-1);
  const editing = last?.status === "running";
  const changed = new Set(open ? last?.changes.filter((c) => !c.undone).map((c) => c.findingId) : []);

  const selected = findings.filter((f) => (decided ? decided.selected.includes(f.id) : !left.has(f.id)));
  const event: ReviewEvent = decided?.event ?? (own ? "COMMENT" : picked ?? (selected.some((f) => f.severity === "critical" || f.severity === "high") ? "REQUEST_CHANGES" : "COMMENT"));
  const empty = event !== "APPROVE" && !selected.length && !body.trim();

  return (
    <div className="decision">
      <section aria-label={t("decision.title")}>
        <h2>{t("decision.title")}</h2>
        {state.error && <p className="error">{t("decision.notPosted")} {tr(state.error)}</p>}
        {merge?.output?.missing?.length > 0 && (
          <p className="warning">{t("decision.incomplete", { count: merge!.output.missing.length, steps: steps(merge!.output.missing) })} {run.flow.nodes.filter((n) => merge!.output.missing.includes(n.label)).map((n) => (
            <button key={n.id} className="link" onClick={() => show(n.id)}>{t(open ? "decision.seeWhyOrRun" : "decision.seeWhy")}{merge!.output.missing.length > 1 ? ` (${tr(n.label)})` : ""}</button>
          ))}</p>
        )}
        {merge?.output?.again && run.status === "running" && <p className="soft">{t("decision.runningAgain", { steps: steps(run.flow.nodes.filter((n) => merge.output.again.includes(n.id)).map((n) => n.label)) })}</p>}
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
          <form className="publish" onSubmit={async (e) => {
            e.preventDefault();
            setSending(true);
            await act(() => client.run.approve.mutate({ id: run.id, event, body, selected: selected.map((f) => f.id) }));
            setSending(false);
          }}>
            <label htmlFor="body">{t("decision.message")}</label>
            <textarea id="body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
            <fieldset>
              <legend className="soft small">{own ? t("decision.own") : t("decision.reviewAs")}</legend>
              {EVENTS.map((value) => (
                <label key={value}><input type="radio" name="event" checked={event === value} disabled={own && value !== "COMMENT"} onChange={() => setPicked(value)} /> {t(`decision.event.${value}`)}</label>
              ))}
            </fieldset>
            {editing && <p className="soft small">{t("decision.editing")}</p>}
            <div className="row">
              <button className="primary" disabled={empty || sending || editing}>{selected.length ? t("decision.publishWith", { action: t(`decision.publish.${event}`), n: selected.length }) : t(`decision.publish.${event}`)}</button>
              <button type="button" className="quiet" onClick={() => void act(() => client.run.discard.mutate({ id: run.id }))}>{t("decision.discard")}</button>
            </div>
          </form>
        ) : decided && <p className="soft">{t("decision.chose", { event: t(`decision.event.${event}`).toLowerCase(), n: selected.length, total: findings.length })}{url && <> <a href={url} target="_blank" rel="noreferrer">{t("common.openOnGitHub")}</a></>}</p>}
        <Chat detail={detail} engines={engines} open={open} act={act} />
      </div>
    </div>
  );
}
