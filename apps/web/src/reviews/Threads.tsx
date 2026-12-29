import { useTranslation } from "react-i18next";
import type { Thread } from "@torii/shared";
import { useDraft } from "../common/drafts.ts";
import { locale } from "../common/i18n.ts";

type Edit = { from: string; reply?: string; close?: boolean };
/** What the user changed by hand counts only until the AI changes the same one. */
const version = (t: Thread) => JSON.stringify([t.reply, t.close]);

/** The open findings with the user's edits on top. */
export function useThreads(runId: string, threads: Thread[]) {
  const [edits, setEdits] = useDraft<Record<string, Edit>>(`${runId} threads`, {});
  const current = threads.map((t) => {
    const edit = edits[t.id];
    return edit?.from === version(t) ? { ...t, reply: edit.reply ?? t.reply, close: edit.close ?? t.close } : t;
  });
  const edit = (id: string, change: Partial<Pick<Thread, "reply" | "close">>) => setEdits((all) => {
    const from = version(threads.find((t) => t.id === id)!);
    return { ...all, [id]: { ...(all[id]?.from === from ? all[id] : {}), ...change, from } };
  });
  return [current, edit] as const;
}

export function ThreadView({ t: thread, changed, edit }: { t: Thread; changed?: boolean; edit?: (change: Partial<Pick<Thread, "reply" | "close">>) => void }) {
  const { t } = useTranslation();
  const verdict = thread.verdict ?? "unchecked";
  const place = `${thread.path}${thread.line ? `:${thread.line}` : ""}`;
  return (
    <div className="finding">
      <div className="finding-head">
        <span className={`severity verdict ${verdict}`}>{t(`thread.verdict.${verdict}`)}</span>
        <span className="soft small">{thread.id}</span>
        <strong>{thread.title}</strong>
        {changed && <span className="changed small">{t("finding.changed")}</span>}
      </div>
      {thread.path && (thread.url ? <a href={thread.url} target="_blank" rel="noreferrer"><code>{place}</code></a> : <code>{place}</code>)}
      {thread.reason && <p>{thread.reason}</p>}
      {verdict === "accepted" && edit && !thread.close && <p className="warning small">{t("thread.youDecide")}</p>}
      {thread.resolved && <p className="soft small">{t("thread.resolvedByOthers")}</p>}
      <details>
        <summary className="soft small">{t("thread.conversation", { count: thread.replies.length })}</summary>
        <p>{thread.body}</p>
        {thread.replies.map((r) => (
          <div key={`${r.at} ${r.author}`} className="answer">
            <span className="soft small">{r.mine ? t("chat.you") : r.author} · {new Date(r.at).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })}</span>
            <p>{r.text}</p>
          </div>
        ))}
      </details>
      {edit && (
        <div className="thread-edit">
          <label className="small soft" htmlFor={`reply-${thread.id}`}>{thread.node ? t("thread.reply") : t("thread.replyInReview")}</label>
          <textarea id={`reply-${thread.id}`} rows={2} value={thread.reply} placeholder={t("thread.noReply")} onChange={(e) => edit({ reply: e.target.value })} />
          <label><input type="checkbox" checked={thread.close} onChange={(e) => edit({ close: e.target.checked })} /> {t("thread.close")}</label>
        </div>
      )}
      {!edit && thread.reply && <div className="answer"><span className="soft small">{t("thread.reply")}</span><p>{thread.reply}</p></div>}
      {!edit && thread.close && <p className="soft small">{t("thread.closes")}</p>}
    </div>
  );
}
