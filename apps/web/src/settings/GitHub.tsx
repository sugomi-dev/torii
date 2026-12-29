import { useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { type AppState, client } from "../common/api.ts";
import { tr } from "../common/i18n.ts";
import { Status } from "./Status.tsx";

export function GitHub({ state, act }: { state: AppState; act: Act }) {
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
        <button className="quiet" disabled={busy} onClick={async () => { if (await run(() => client.logout.mutate())) location.assign("/"); }}>{t("settings.github.signOut")}</button>
      </div>
    </section>
  );
}
