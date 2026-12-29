import { useEffect, useRef, useState } from "react";
import { type ChatMessage, ENGINES, ENGINE_NAME, type Engine, type Finding, type Proposal, type ReviewEvent } from "@torii/shared";
import { type AppState, type RunDetail, client } from "./api.ts";

export function FindingView({ f, children }: { f: Pick<Finding, "path" | "line" | "severity" | "title" | "body"> & Partial<Finding>; children?: React.ReactNode }) {
  return (
    <div className="finding">
      <div className="finding-head">
        <span className={`severity ${f.severity}`}>{f.severity}</span>
        <strong>{f.title}</strong>
      </div>
      {f.path && <code>{f.path}{f.line ? `:${f.line}` : ""}</code>}
      <p>{f.body}</p>
      {f.source && <p className="soft small">Found by {f.source}{f.inline === false ? ". Goes in the review's text, because the line is not in the diff." : ""}</p>}
      {children}
    </div>
  );
}

const ACTION = { add: "Add a finding", update: "Change a finding", remove: "Remove a finding" };

function Suggestion({ p, findings, open, settle }: { p: Proposal; findings: Finding[]; open: boolean; settle: (accept: boolean) => void }) {
  const target = findings.find((f) => f.id === p.findingId);
  const shown = p.finding ?? target;
  return (
    <div className="suggestion">
      <strong className="small">{ACTION[p.action]}</strong>
      {p.action === "update" && target && target.title !== p.finding?.title && <p className="soft small">Was: {target.title}</p>}
      {shown && <FindingView f={{ ...shown, source: undefined }} />}
      {p.state !== "open" ? <p className="soft small">{p.state === "applied" ? "Applied" : "Dismissed"}</p>
        : open && <div className="row"><button onClick={() => settle(true)}>Apply</button><button className="quiet" onClick={() => settle(false)}>Dismiss</button></div>}
    </div>
  );
}

function Chat({ detail, findings, engines, open, act }: { detail: RunDetail; findings: Finding[]; engines: AppState["engines"]; open: boolean; act: Act }) {
  const { run, messages } = detail;
  const [text, setText] = useState("");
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
      <span className="soft small">{m.role === "user" ? "You" : ENGINE_NAME[m.engine]}</span>
      <p>{m.status === "running" ? "Reading the code…" : m.text}</p>
      {m.proposals.map((p) => (
        <Suggestion key={p.id} p={p} findings={findings} open={open}
          settle={(accept) => void act(() => client.chat.settle.mutate({ id: run.id, messageId: m.id, proposalId: p.id, accept }))} />
      ))}
    </div>
  );
  return (
    <section className="chat" aria-label="Discussion">
      <h2>Discussion</h2>
      <div ref={list} className="messages" aria-live="polite">
        {!messages.length && <p className="soft">{open ? "Ask about a finding, question it, or ask for a better wording. Nothing here goes to GitHub." : "There was no discussion."}</p>}
        {messages.map(view)}
      </div>
      {open && (
        <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <textarea aria-label="Message" rows={3} value={text} placeholder="Is the first finding really reachable?" onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
          <div className="row">
            <select aria-label="Who answers" value={engine} onChange={(e) => setEngine(e.target.value as Engine)}>
              {ENGINES.map((e) => <option key={e} value={e} disabled={!engines[e].ready}>{ENGINE_NAME[e]}{engines[e].ready ? "" : " (not ready)"}</option>)}
            </select>
            {busy ? <button type="button" className="quiet" onClick={() => void act(() => client.chat.stop.mutate({ id: run.id }))}>Stop</button>
              : <button disabled={!text.trim() || !engines[engine].ready}>Send</button>}
          </div>
        </form>
      )}
    </section>
  );
}

/** Runs a mutation and shows its error, if any. True when it worked. */
export type Act = (work: () => Promise<unknown>) => Promise<boolean>;
const EVENTS: [ReviewEvent, string][] = [["REQUEST_CHANGES", "Request changes"], ["COMMENT", "Comment"], ["APPROVE", "Approve"]];
const PUBLISH = { REQUEST_CHANGES: "Request changes on GitHub", COMMENT: "Comment on GitHub", APPROVE: "Approve on GitHub" };

export function Decision({ detail, engines, act }: { detail: RunDetail; engines: AppState["engines"]; act: Act }) {
  const { run, nodes, own } = detail;
  const node = run.flow.nodes.find((n) => n.type === "approval")!;
  const state = nodes.find((n) => n.nodeId === node.id)!;
  const merge = nodes.find((n) => run.flow.edges.some((e) => e.from === n.nodeId && e.to === node.id));
  const findings: Finding[] = state.output?.findings ?? [];
  const decided = state.output?.decision;
  const open = state.status === "waiting";
  const url: string | undefined = nodes.find((n) => n.output?.url)?.output.url;
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [body, setBody] = useState("");
  const [picked, setPicked] = useState<ReviewEvent | null>(null);
  const [sending, setSending] = useState(false);

  const selected = findings.filter((f) => (decided ? decided.selected.includes(f.id) : !left.has(f.id)));
  const event: ReviewEvent = decided?.event ?? (own ? "COMMENT" : picked ?? (selected.some((f) => f.severity === "critical" || f.severity === "high") ? "REQUEST_CHANGES" : "COMMENT"));
  const empty = event !== "APPROVE" && !selected.length && !body.trim();

  return (
    <div className="decision">
      <section aria-label="Findings">
        <h2>Findings</h2>
        {state.error && <p className="error">Nothing was posted. {state.error}</p>}
        {merge?.output?.missing?.length > 0 && <p className="warning">Incomplete: {merge!.output.missing.join(", ")} failed. Select it in the graph to see why.</p>}
        {!findings.length && <p className="soft">{merge?.output?.missing?.length ? "The reviewers that finished found nothing to report." : "The reviewers found nothing to report."}</p>}
        <ul className="findings">
          {findings.map((f) => (
            <li key={f.id}>
              <input type="checkbox" aria-label={`Include: ${f.title}`} checked={selected.includes(f)} disabled={!open}
                onChange={() => setLeft((s) => { const next = new Set(s); if (!next.delete(f.id)) next.add(f.id); return next; })} />
              <FindingView f={f} />
            </li>
          ))}
        </ul>
        {open ? (
          <form className="publish" onSubmit={async (e) => {
            e.preventDefault();
            setSending(true);
            await act(() => client.run.approve.mutate({ id: run.id, event, body, selected: selected.map((f) => f.id) }));
            setSending(false);
          }}>
            <label htmlFor="body">Message (optional with findings)</label>
            <textarea id="body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
            <fieldset>
              <legend className="soft small">{own ? "This is your own pull request, so GitHub only allows comments." : "Review as"}</legend>
              {EVENTS.map(([value, label]) => (
                <label key={value}><input type="radio" name="event" checked={event === value} disabled={own && value !== "COMMENT"} onChange={() => setPicked(value)} /> {label}</label>
              ))}
            </fieldset>
            <div className="row">
              <button className="primary" disabled={empty || sending}>{PUBLISH[event]}{selected.length ? ` with ${selected.length}` : ""}</button>
              <button type="button" className="quiet" onClick={() => void act(() => client.run.discard.mutate({ id: run.id }))}>Discard review</button>
            </div>
          </form>
        ) : decided && <p className="soft">You chose: {EVENTS.find(([v]) => v === decided.event)![1].toLowerCase()}, with {selected.length} of {findings.length} findings.{url && <> <a href={url} target="_blank" rel="noreferrer">Open the review on GitHub</a></>}</p>}
      </section>
      <Chat detail={detail} findings={findings} engines={engines} open={open} act={act} />
    </div>
  );
}
