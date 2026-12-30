import { LANGUAGES, type Language as Name } from "@torii/shared";
import { useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { type AppState, client } from "../common/api.ts";
import { LOCALE_NAMES, type Locale, locale, setLocale } from "../common/i18n.ts";

export function Reviewers() {
  const { t } = useTranslation();
  return (
    <section>
      <h2>{t("settings.reviewers.title")}</h2>
      <p className="soft">{t("settings.reviewers.about")}</p>
      <div className="row"><a className="button quiet" href="#flow">{t("settings.reviewers.edit")}</a></div>
    </section>
  );
}

export function Language({ state, act }: { state: AppState; act: Act }) {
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
        <select id="language" value={state.language} disabled={busy} onChange={(e) => void run(() => client.settings.setLanguage.mutate({ language: e.target.value as Name }))}>
          {Object.entries(LANGUAGES).map(([name, label]) => <option key={name} value={name}>{name ? label : t("settings.language.samePull")}</option>)}
        </select>
        </li>
      </ul>
      <p className="soft">{t("settings.language.about")}</p>
    </section>
  );
}

/** Whose requests start a review. */
export function Requests({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [busy, run] = useBusy(act);
  return (
    <section>
      <h2>{t("settings.requests.title")}</h2>
      <label className="auto"><input type="checkbox" checked={state.teams} disabled={busy} onChange={(e) => { const on = e.target.checked; void run(() => client.settings.setTeams.mutate({ on })); }} /><span>{t("settings.requests.teams")}<span className="soft small">{t("settings.requests.about")}</span></span></label>
    </section>
  );
}

export function Autopilot({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [busy, run] = useBusy(act);
  return (
    <section>
      <h2>{t("auto.title")}</h2>
      <label className="auto"><input type="checkbox" checked={state.autopilot} disabled={busy} onChange={(e) => { const on = e.target.checked; void run(() => client.settings.setAutopilot.mutate({ on })); }} /><span>{t("auto.default")}<span className="soft small">{t("auto.about")}</span></span></label>
      <p className="soft">{t("auto.risk")}</p>
    </section>
  );
}
