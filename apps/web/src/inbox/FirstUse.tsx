import { ENGINES } from "@torii/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Act } from "../common/act.ts";
import { type AppState, client } from "../common/api.ts";
import { tr } from "../common/i18n.ts";
import { ago } from "./ago.ts";
import { Requests } from "./Requests.tsx";
import { ReviewLink } from "./ReviewLink.tsx";

const SHOWN = 10;

function Missing({ title, text }: { title: string; text: string }) {
  const { t } = useTranslation();
  return <li><h2>{title}</h2><p>{text}</p><a className="button" href="#settings">{t("guide.connect")}</a></li>;
}

/** Before there is any review: what has to be connected, and then what to start with. */
export function FirstUse({ state, act, now }: { state: AppState; act: Act; now: number }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const github = state.tools.git.ready && state.tools.gh.ready;
  const ai = ENGINES.some((e) => state.engines[e].ready);
  const { pulls, own, poll } = state;
  const once = async (what: string, work: () => Promise<unknown>) => { setBusy(what); await act(work); setBusy(null); };
  const start = (p: { repo: string; number: number }) => void once(`${p.repo}#${p.number}`, async () => { location.hash = (await client.run.start.mutate({ repo: p.repo, number: p.number })).id; });

  if (!github || !ai) return (
    <main className="first">
      <div><h1>{t("guide.setup")}</h1><p className="soft">{t("guide.setupAbout")}</p></div>
      <ul className="missing">
        {!github && <Missing title={t("guide.github")} text={t("guide.githubText")} />}
        {!ai && <Missing title={t("guide.ai")} text={t("guide.aiText")} />}
      </ul>
    </main>
  );

  const searching = !poll.lastAt && !pulls.length && !own.length;
  return (
    <main className="first">
      <div>
        <h1>{searching ? t("guide.searching") : pulls.length ? t("guide.waiting", { count: pulls.length }) : t("guide.none")}</h1>
        {!searching && <p className="soft">{pulls.length ? `${t("guide.waitingAbout")} ${t("guide.next")}` : t(own.length ? "guide.noneOwn" : "guide.noneAbout")}</p>}
        {poll.error && <p className="error">{tr(poll.error)}</p>}
      </div>
      {pulls.length > 0 && <Requests pulls={all ? pulls : pulls.slice(0, SHOWN)} now={now} busy={busy} start={start} />}
      {!all && pulls.length > SHOWN && <div><button className="quiet" onClick={() => setAll(true)}>{t("home.showMore", { n: pulls.length - SHOWN })}</button></div>}
      {own.length > 0 && <section><h2>{t("guide.own")}</h2><Requests pulls={own.slice(0, SHOWN)} now={now} busy={busy} start={start} /></section>}
      <ReviewLink act={act} label={t(pulls.length || own.length ? "guide.other" : "guide.link")} />
      <div className="row">
        <button className="quiet" disabled={!!busy} onClick={() => void once("poll", () => client.checkNow.mutate())}>{t("home.checkNow")}</button>
        {poll.lastAt && <span className="soft small">{t("home.checked", { when: ago(poll.lastAt, now) })}</span>}
      </div>
    </main>
  );
}
