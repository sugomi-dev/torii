import { ENGINES, ENGINE_NAME } from "@torii/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { type AppState, client } from "../common/api.ts";
import { locale } from "../common/i18n.ts";
import { ReviewLink } from "./ReviewLink.tsx";

function Step({ title, done, children }: { title: string; done: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <li className={done ? "done" : ""}>
      <h2>{title}{done && <span className="changed small"> {t("guide.done")}</span>}</h2>
      {children}
    </li>
  );
}

/** What is missing for the first review. It goes away when there is one. */
export function Guide({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [busy, run] = useBusy(act);
  const { installations } = state;
  const ready = ENGINES.filter((e) => state.engines[e].ready);
  const names = (list: string[]) => new Intl.ListFormat(locale()).format(list);
  const accounts = installations?.map((i) => i.account) ?? [];
  return (
    <section className="guide">
      <h1>{t("guide.title")}</h1>
      <p className="soft">{t("guide.about")}</p>
      <ol>
        <Step title={t("guide.repositories")} done={!!accounts.length}>
          <p>{accounts.length ? t("guide.repositoriesDone", { names: names(accounts) }) : installations ? t("guide.repositoriesText") : t("home.checking")}</p>
          {installations && !accounts.length && (
            <div className="row">
              <a className="button" href={state.installUrl} target="_blank" rel="noreferrer">{t("settings.github.choose")}</a>
              <button className="quiet" disabled={busy} onClick={() => void run(() => client.checkNow.mutate())}>{t("guide.installed")}</button>
            </div>
          )}
        </Step>
        <Step title={t("guide.ai")} done={!!ready.length}>
          <p>{ready.length ? t("guide.aiDone", { names: names(ready.map((e) => ENGINE_NAME[e])) }) : t("guide.aiText")}</p>
          {!ready.length && <div className="row"><a className={accounts.length ? "button" : "button quiet"} href="#settings">{t("guide.connect")}</a></div>}
        </Step>
        <Step title={t("guide.review")} done={false}>
          <p>{t("guide.reviewText")}</p>
          {accounts.length > 0 && ready.length > 0 ? <ReviewLink act={act} label={t("guide.link")} /> : <p className="soft">{t("guide.reviewLocked")}</p>}
        </Step>
      </ol>
    </section>
  );
}
