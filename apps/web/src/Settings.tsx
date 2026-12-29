import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { LANGUAGES, type Language as Name } from "@torii/shared";
import { type AppState, client } from "./api.ts";
import { type Act, EngineSelect } from "./Decision.tsx";
import { type Locale, LOCALE_NAMES, locale, setLocale, tr } from "./i18n.ts";

const CLAUDE_LOGIN = `docker compose ${import.meta.env.DEV ? "-f infra/docker-compose.dev.yml " : ""}exec claude claude auth login`;

const Status = ({ ready, text }: { ready: boolean; text: string }) => <span className="small"><i className={`dot ${ready ? "done" : "failed"}`} />{text}</span>;

/** Runs one change at a time, so nothing is sent twice. */
function useBusy(act: Act) {
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>) => { setBusy(true); const ok = await act(work); setBusy(false); return ok; };
  return [busy, run] as const;
}

function GitHub({ state, act }: { state: AppState; act: Act }) {
  const [busy, run] = useBusy(act);
  const { t } = useTranslation();
  const list = state.installations;
  // GitHub may send a permission that has no text here.
  const named = (group: "permission" | "access", name: string) => t(`settings.github.${group}.${name}` as "settings.github.access.read", { defaultValue: name });
  return (
    <section>
      <div className="section-head"><h2>GitHub</h2><Status ready={!state.poll.error} text={t("settings.github.signedInAs", { login: state.login })} /></div>
      {state.poll.error && <p className="error">{tr(state.poll.error)}</p>}
      <p className="soft">{t("settings.github.about")}</p>
      {list && !list.length && <p className="warning">{t("settings.github.none")}</p>}
      {!!list?.length && (
        <ul className="accounts">
          {list.map((i) => (
            <li key={i.account}>
              <div>
                <strong>{i.account}</strong> <span className="soft">{i.suspended ? t("settings.github.suspended") : i.all ? t("settings.github.allRepositories") : t("settings.github.chosenRepositories")}</span>
                <p className="soft small">{Object.entries(i.permissions).map(([name, level]) => `${named("permission", name)}: ${named("access", level)}`).join(" · ")}</p>
              </div>
              <a className="button quiet" href={i.url} target="_blank" rel="noreferrer" aria-label={t("settings.github.changeLabel", { account: i.account })}>{t("settings.github.change")}</a>
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <a className={list?.length ? "button quiet" : "button"} href={state.installUrl} target="_blank" rel="noreferrer">{list?.length ? t("settings.github.add") : t("settings.github.choose")}</a>
        {state.appUrl && <a className="button quiet" href={state.appUrl} target="_blank" rel="noreferrer">{t("settings.github.app")}</a>}
        <button className="quiet" disabled={busy} onClick={async () => { if (await run(() => client.logout.mutate())) location.assign("/"); }}>{t("settings.github.signOut")}</button>
      </div>
    </section>
  );
}

function Codex({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const { ready, detail } = state.engines.codex;
  const [url, setUrl] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [busy, run] = useBusy(act);
  const begin = () => {
    // Opened right on the click, or the browser would block it as a popup.
    const tab = window.open("about:blank", "_blank");
    void run(async () => {
      try {
        const login = await client.codexLogin.start.mutate();
        setUrl(login.url);
        if (tab) { tab.opener = null; tab.location.href = login.url; }
      } catch (e) { tab?.close(); throw e; }
    });
  };
  return (
    <section>
      <div className="section-head"><h2>Codex</h2><Status ready={ready} text={tr(detail)} /></div>
      <p className="soft">{t("settings.codex.about")}</p>
      {ready ? (
        <div className="row"><button className="quiet" disabled={busy} onClick={async () => { if (await run(() => client.codexLogin.logout.mutate())) { setUrl(null); setAddress(""); } }}>{t("settings.codex.signOut")}</button></div>
      ) : (
        <>
          <div className="row"><button className={url ? "" : "primary"} disabled={busy} onClick={begin}>{url ? t("settings.codex.startAgain") : t("settings.codex.signIn")}</button></div>
          {url && (
            <form onSubmit={(e) => { e.preventDefault(); void run(() => client.codexLogin.finish.mutate({ address: address.trim() })); }}>
              <p><Trans i18nKey="settings.codex.finishOn" components={{ a: <a href={url} target="_blank" rel="noreferrer" /> }} /></p>
              <label htmlFor="address">{t("settings.codex.address")}</label>
              <div className="row">
                <input id="address" type="url" required value={address} placeholder="http://127.0.0.1:1455/auth/callback?code=…" onChange={(e) => setAddress(e.target.value)} />
                <button disabled={busy || !address.trim()}>{t("settings.codex.finish")}</button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}

function Claude({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const { ready, detail } = state.engines.claude;
  const [key, setKey] = useState("");
  const [busy, run] = useBusy(act);
  const saved = state.claudeKeyHint;
  return (
    <section>
      <div className="section-head"><h2>Claude Code</h2><Status ready={ready} text={ready && saved ? t("settings.claude.usingKey") : tr(detail)} /></div>
      {saved ? (
        <>
          <p><Trans i18nKey="settings.claude.saved" values={{ hint: saved }} components={{ code: <code /> }} /></p>
          <div className="row"><button className="quiet" disabled={busy} onClick={() => void run(() => client.claudeKey.remove.mutate())}>{t("settings.claude.remove")}</button></div>
        </>
      ) : (
        <form onSubmit={async (e) => { e.preventDefault(); if (await run(() => client.claudeKey.save.mutate({ key: key.trim() }))) setKey(""); }}>
          <label htmlFor="claude-key"><Trans i18nKey="settings.claude.enter" components={{ a: <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer" /> }} /></label>
          <div className="row">
            <input id="claude-key" type="password" autoComplete="off" spellCheck={false} required value={key} placeholder="sk-ant-api…" onChange={(e) => setKey(e.target.value)} />
            <button className={ready ? "" : "primary"} disabled={busy || !key.trim()}>{busy ? t("settings.claude.checking") : t("settings.claude.save")}</button>
          </div>
        </form>
      )}
      <details>
        <summary className="soft">{t("settings.claude.subscription")}</summary>
        <p>{t("settings.claude.subscriptionHow")}</p>
        <p><code>{CLAUDE_LOGIN}</code></p>
        {saved && <p>{t("settings.claude.thenRemove")}</p>}
      </details>
    </section>
  );
}

function Reviewers({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [busy, run] = useBusy(act);
  return (
    <section>
      <h2>{t("settings.reviewers.title")}</h2>
      <p className="soft">{t("settings.reviewers.about")}</p>
      <ul className="accounts">
        {state.reviewers.map((r) => (
          <li key={r.id}>
            <strong>{tr(r.label)}</strong>
            <EngineSelect label={t("settings.reviewers.label", { step: tr(r.label) })} engines={state.engines} value={r.engine} disabled={busy} onChange={(engine) => void run(() => client.setReviewer.mutate({ node: r.id, engine }))} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Language({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [busy, run] = useBusy(act);
  return (
    <section>
      <h2>{t("settings.language.title")}</h2>
      <ul className="accounts">
        <li>
          <label htmlFor="locale"><strong>{t("settings.language.panel")}</strong></label>
          <select id="locale" value={locale()} disabled={busy} onChange={(e) => void run(() => setLocale(e.target.value as Locale))}>
            {LOCALE_NAMES.map(([id, name]) => <option key={id} value={id} lang={id}>{name}</option>)}
          </select>
        </li>
        <li>
        <label htmlFor="language"><strong>{t("settings.language.reviews")}</strong></label>
        <select id="language" value={state.language} disabled={busy} onChange={(e) => void run(() => client.setLanguage.mutate({ language: e.target.value as Name }))}>
          {/* REVIEW_LANGUAGE can hold any other. */}
          {!(state.language in LANGUAGES) && <option value={state.language}>{state.language}</option>}
          {Object.entries(LANGUAGES).map(([name, label]) => <option key={name} value={name}>{name ? label : t("settings.language.samePull")}</option>)}
        </select>
        </li>
      </ul>
      <p className="soft">{t("settings.language.about")}</p>
    </section>
  );
}

function Autopilot({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [busy, run] = useBusy(act);
  return (
    <section>
      <h2>{t("auto.title")}</h2>
      <label className="auto"><input type="checkbox" checked={state.autopilot} disabled={busy} onChange={(e) => { const on = e.target.checked; void run(() => client.setAutopilot.mutate({ on })); }} /><span>{t("auto.default")}<span className="soft small">{t("auto.about")}</span></span></label>
      <p className="soft">{t("auto.risk")}</p>
    </section>
  );
}

export function Settings({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  return (
    <main className="settings">
      <div className="title"><h1>{t("settings.title")}</h1><a href="#">{t("settings.back")}</a></div>
      <div className="settings-grid">
        <div><GitHub state={state} act={act} /></div>
        <div>
          <Claude state={state} act={act} />
          <Codex state={state} act={act} />
        </div>
        <div>
          <Reviewers state={state} act={act} />
          <Autopilot state={state} act={act} />
          <Language state={state} act={act} />
        </div>
      </div>
    </main>
  );
}
