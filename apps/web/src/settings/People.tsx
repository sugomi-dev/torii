import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { type AppState, client } from "../common/api.ts";

/** Who may use this Torii. Only the owner sees it. */
export function People({ people, act }: { people: NonNullable<AppState["people"]>; act: Act }) {
  const { t } = useTranslation();
  const [login, setLogin] = useState("");
  const [busy, run] = useBusy(act);
  return (
    <section>
      <h2>{t("settings.people.title")}</h2>
      <p className="soft">{t("settings.people.about")}</p>
      <ul className="accounts">
        {people.map((p) => (
          <li key={p.id}>
            <div><strong>{p.login}</strong> <span className="soft">{p.isOwner ? t("settings.people.owner") : p.joined ? "" : t("settings.people.invited")}</span></div>
            {!p.isOwner && <button className="quiet" disabled={busy} aria-label={t("settings.people.removeLabel", { login: p.login })}
              onClick={() => { if (confirm(t("settings.people.removeConfirm", { login: p.login }))) void run(() => client.people.remove.mutate({ id: p.id })); }}>{t("settings.people.remove")}</button>}
          </li>
        ))}
      </ul>
      <form onSubmit={async (e) => { e.preventDefault(); if (await run(() => client.people.invite.mutate({ login: login.trim() }))) setLogin(""); }}>
        <label htmlFor="invite">{t("settings.people.login")}</label>
        <div className="row">
          <input id="invite" type="text" autoComplete="off" spellCheck={false} required value={login} onChange={(e) => setLogin(e.target.value)} />
          <button disabled={busy || !login.trim()}>{t("settings.people.invite")}</button>
        </div>
      </form>
    </section>
  );
}
