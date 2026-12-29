import { type ChatMessage, ENGINES, ENGINE_NAME, type Engine } from "@torii/shared";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Act } from "../common/act.ts";
import { type AppState, type RunDetail, client } from "../common/api.ts";
import { useDraft } from "../common/drafts.ts";
import { EngineSelect } from "../common/EngineSelect.tsx";
import { tr } from "../common/i18n.ts";
import { FindingView } from "./FindingView.tsx";
import { ThreadView } from "./Threads.tsx";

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
export function Chat({ detail, engines, open, act }: { detail: RunDetail; engines: AppState["engines"]; open: boolean; act: Act }) {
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
