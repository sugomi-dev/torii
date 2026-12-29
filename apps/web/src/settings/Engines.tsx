import { ENGINE_NAME, type Engine } from "@torii/shared";
import { type ReactNode, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { type AppState, client } from "../common/api.ts";
import { tr } from "../common/i18n.ts";
import { Status } from "./Status.tsx";

const CLAUDE_LOGIN = `docker compose ${import.meta.env.DEV ? "-f infra/docker-compose.dev.yml " : ""}exec claude claude auth login`;
const KEYS: Record<Engine, { page: string; looks: string }> = {
  claude: { page: "https://platform.claude.com/settings/keys", looks: "sk-ant-api…" },
  codex: { page: "https://platform.openai.com/api-keys", looks: "sk-…" },
  gemini: { page: "https://aistudio.google.com/apikey", looks: "AIza…" },
};

function ApiKey({ engine, state, act }: { engine: Engine; state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [key, setKey] = useState("");
  const [busy, run] = useBusy(act);
  const { ready } = state.engines[engine];
  const saved = state.keys[engine];
  if (saved) return (
    <>
      <p><Trans i18nKey={`settings.${engine}.saved`} values={{ hint: saved }} components={{ code: <code /> }} /></p>
      <div className="row"><button className="quiet" disabled={busy} onClick={() => void run(() => client.engines.removeKey.mutate({ engine }))}>{t("settings.keys.remove")}</button></div>
    </>
  );
  return (
    <form onSubmit={async (e) => { e.preventDefault(); if (await run(() => client.engines.saveKey.mutate({ engine, key: key.trim() }))) setKey(""); }}>
      <label htmlFor={`${engine}-key`}><Trans i18nKey={`settings.${engine}.enter`} components={{ a: <a href={KEYS[engine].page} target="_blank" rel="noreferrer" /> }} /></label>
      <div className="row">
        <input id={`${engine}-key`} type="password" autoComplete="off" spellCheck={false} required value={key} placeholder={KEYS[engine].looks} onChange={(e) => setKey(e.target.value)} />
        <button className={ready ? "" : "primary"} disabled={busy || !key.trim()}>{busy ? t("settings.keys.checking") : t("settings.keys.save")}</button>
      </div>
    </form>
  );
}

/** Only for the owner: a plan may only be used on a machine of who pays for it. */
function ChatGPT({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [busy, run] = useBusy(act);
  const begin = () => {
    // Opened right on the click, or the browser would block it as a popup.
    const tab = window.open("about:blank", "_blank");
    void run(async () => {
      try {
        const login = await client.engines.startChatGPT.mutate();
        setUrl(login.url);
        if (tab) { tab.opener = null; tab.location.href = login.url; }
      } catch (e) { tab?.close(); throw e; }
    });
  };
  if (state.chatgpt) return (
    <>
      <p>{state.chatgpt.email ? <Trans i18nKey="settings.codex.planOf" values={{ email: state.chatgpt.email }} components={{ b: <b /> }} /> : t("settings.codex.plan")}</p>
      <p className="soft">{t("settings.codex.planHow")}</p>
      <div className="row">
        <a className="button" href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">{t("settings.codex.usage")}</a>
        <button className="quiet" disabled={busy} onClick={() => void run(() => client.engines.leaveChatGPT.mutate())}>{t("settings.codex.signOut")}</button>
      </div>
    </>
  );
  return (
    <>
      <p className="soft">{t("settings.codex.about")}</p>
      <div className="row"><button className={url ? "" : "primary"} disabled={busy} onClick={begin}>{url ? t("settings.codex.startAgain") : t("settings.codex.signIn")}</button></div>
      {url && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await run(() => client.engines.finishChatGPT.mutate({ address: address.trim() }))) { setUrl(null); setAddress(""); } }}>
          <p><Trans i18nKey="settings.codex.finishOn" components={{ a: <a href={url} target="_blank" rel="noreferrer" /> }} /></p>
          <label htmlFor="address">{t("settings.codex.address")}</label>
          <div className="row">
            <input id="address" type="url" autoComplete="off" required value={address} placeholder="http://127.0.0.1:1455/auth/callback?code=…" onChange={(e) => setAddress(e.target.value)} />
            <button className="primary" disabled={busy || !address.trim()}>{t("settings.codex.finish")}</button>
          </div>
        </form>
      )}
      {state.engines.codex.ready && !url && (
        <>
          <p>{t("settings.codex.own")}</p>
          <div className="row"><button className="quiet" disabled={busy} onClick={() => void run(() => client.engines.codexLogout.mutate())}>{t("settings.codex.ownSignOut")}</button></div>
        </>
      )}
    </>
  );
}

function ClaudeSubscription({ saved }: { saved: boolean }) {
  const { t } = useTranslation();
  return (
    <details>
      <summary className="soft">{t("settings.claude.subscription")}</summary>
      <p>{t("settings.claude.subscriptionHow")}</p>
      <p><code>{CLAUDE_LOGIN}</code></p>
      {saved && <p>{t("settings.claude.thenRemove")}</p>}
    </details>
  );
}

function EngineSection({ engine, state, children }: { engine: Engine; state: AppState; children: ReactNode }) {
  const { t } = useTranslation();
  const { ready, detail } = state.engines[engine];
  return (
    <section>
      <div className="section-head"><h2>{ENGINE_NAME[engine]}</h2><Status ready={ready} text={ready && state.keys[engine] ? t("settings.keys.using") : tr(detail)} /></div>
      {children}
    </section>
  );
}

/** The AIs, each with the account of who is signed in. */
export function Engines({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const isOwner = !!state.people;
  return (
    <>
      <EngineSection engine="claude" state={state}>
        <ApiKey engine="claude" state={state} act={act} />
        {isOwner && <ClaudeSubscription saved={!!state.keys.claude} />}
      </EngineSection>
      <EngineSection engine="codex" state={state}>
        {isOwner && !state.keys.codex && <ChatGPT state={state} act={act} />}
        <ApiKey engine="codex" state={state} act={act} />
      </EngineSection>
      <EngineSection engine="gemini" state={state}>
        <p className="soft">{t("settings.gemini.paid")}</p>
        <ApiKey engine="gemini" state={state} act={act} />
      </EngineSection>
    </>
  );
}
