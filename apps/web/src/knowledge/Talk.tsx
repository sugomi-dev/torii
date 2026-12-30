import { ENGINE_NAME } from "@torii/shared";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { client, useTalk } from "../common/api.ts";
import { useDraft } from "../common/drafts.ts";
import { tr } from "../common/i18n.ts";

/** The discussion with an AI about one note, which can change it. */
export function Talk({ id, act }: { id: number; act: Act }) {
  const { t } = useTranslation();
  const messages = useTalk(id);
  const [text, setText] = useDraft(`note ${id}`, "");
  const [busy, run] = useBusy(act);
  const list = useRef<HTMLDivElement>(null);
  const last = messages?.at(-1);
  const answering = last?.status === "running";
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [last?.id, last?.status]);
  const send = async () => {
    if (!text.trim() || busy || answering) return;
    if (await run(() => client.knowledge.say.mutate({ id, text }))) setText("");
  };
  return (
    <section className="chat" aria-label={t("knowledge.debate")}>
      <div ref={list} className="messages" aria-live="polite">
        {messages?.length === 0 && <p className="soft">{t("knowledge.debateHint")}</p>}
        {messages?.map((m) => (
          <div key={m.id} className={`message ${m.role} ${m.status}`}>
            <span className="soft small">{m.role === "user" ? t("chat.you") : ENGINE_NAME[m.engine]}</span>
            <p>{m.status === "running" ? t("chat.thinking") : m.status === "failed" ? tr(m.text) : m.text}</p>
            {m.change && (
              <div className={`changes ${m.change.undone ? "undone" : ""}`}>
                <p className="change-text"><span className="soft">{t("knowledge.changedTo")}</span> {m.change.after}</p>
                {m.change.undone ? <span className="soft small">{t("chat.undone")}</span>
                  : <button className="link small" disabled={busy || answering} onClick={() => void run(() => client.knowledge.undo.mutate({ id, message: m.id }))}>{t("chat.undo")}</button>}
              </div>
            )}
          </div>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <textarea aria-label={t("chat.message")} rows={2} value={text} placeholder={t("knowledge.debateExample")} autoFocus onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
        <div className="row">
          {answering ? <button type="button" className="quiet" onClick={() => void act(() => client.knowledge.stop.mutate({ id }))}>{t("chat.stop")}</button>
            : <button disabled={busy || !text.trim()}>{t("chat.send")}</button>}
        </div>
      </form>
    </section>
  );
}
