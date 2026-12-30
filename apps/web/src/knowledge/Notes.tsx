import { NOTE_LIMITS, type Note } from "@torii/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { client, useKnowledge } from "../common/api.ts";
import { Talk } from "./Talk.tsx";
import { locale } from "../common/i18n.ts";

function NoteForm({ label, value, busy, save, cancel }: { label: string; value: string; busy: boolean; save: (text: string) => Promise<boolean>; cancel?: () => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState(value);
  return (
    <form className="field" onSubmit={async (e) => { e.preventDefault(); if (await save(text)) setText(""); }}>
      <textarea aria-label={label} placeholder={cancel ? undefined : t("knowledge.example")} rows={2} maxLength={NOTE_LIMITS.text} value={text} autoFocus={!!cancel} onChange={(e) => setText(e.target.value)} />
      <div className="row">
        <button disabled={busy || !text.trim() || text.trim() === value}>{t(cancel ? "knowledge.save" : "knowledge.add")}</button>
        {cancel && <button type="button" className="quiet" onClick={cancel}>{t("knowledge.cancel")}</button>}
      </div>
    </form>
  );
}

function NoteView({ note, act }: { note: Note; act: Act }) {
  const { t } = useTranslation();
  const [busy, run] = useBusy(act);
  const [editing, setEditing] = useState(false);
  const [debating, setDebating] = useState(false);
  const { id, text, source, from } = note;
  if (editing) return <NoteForm label={t("knowledge.edit")} value={text} busy={busy} cancel={() => setEditing(false)}
    save={async (changed) => { if (await run(() => client.knowledge.edit.mutate({ id, text: changed }))) setEditing(false); return false; }} />;
  return (
    <>
      <p>{text}</p>
      <div className="row small">
        <span className="soft">{t(`knowledge.from.${source}`)}{from && source !== "user" && <> <a href={`#${from.id}`}>#{from.number}</a></>}</span>
        <button className="link" disabled={busy} onClick={() => setEditing(true)}>{t("knowledge.edit")}</button>
        <button className="link" disabled={busy} onClick={() => void run(() => client.knowledge.remove.mutate({ id }))}>{t("knowledge.remove")}</button>
        <button className="link" aria-expanded={debating} onClick={() => setDebating(!debating)}>{t(debating ? "knowledge.closeDebate" : "knowledge.debate")}</button>
      </div>
      {debating && <Talk id={id} act={act} />}
    </>
  );
}

export function Notes({ repo, act }: { repo: string; act: Act }) {
  const { t } = useTranslation();
  const known = useKnowledge(repo);
  const [busy, run] = useBusy(act);
  return (
    <main className="settings knowledge">
      <div className="title"><h1>{repo}</h1><a href="#repos">{t("knowledge.all")}</a></div>
      <p className="soft">{t("knowledge.useOf")}</p>
      {known && (
        <>
          <div className="section-head">
            <p className="soft small">{known.studiedAt ? t("knowledge.studied", { when: new Date(known.studiedAt).toLocaleDateString(locale()) }) : null} {known.due && t("knowledge.due")}</p>
            {!known.due && <button className="quiet" disabled={busy} onClick={() => void run(() => client.knowledge.studyAgain.mutate({ repo }))}>{t("knowledge.studyAgain")}</button>}
          </div>
          <ul className="notes">{known.notes.map((n) => <li key={n.id}><NoteView note={n} act={act} /></li>)}</ul>
          <section>
            <h2>{t("knowledge.teach")}</h2>
            <NoteForm label={t("knowledge.teach")} value="" busy={busy} save={(text) => run(() => client.knowledge.add.mutate({ repo, text }))} />
          </section>
        </>
      )}
    </main>
  );
}
