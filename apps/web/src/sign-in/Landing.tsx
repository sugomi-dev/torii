import { useEffect, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { LOCALE_NAMES, type Locale, locale, setLocale } from "../common/i18n.ts";
import { Logo } from "../common/Logo.tsx";
import "./landing.css";

/** Who installs Torii elsewhere gives the invitations there. */
const OURS = location.hostname === "torii.sugomi.dev";
const CONTACT = "mailto:contact@sugomi.dev";
const SOURCE = "https://github.com/sugomi-dev/torii";

type Status = "done" | "waiting" | "pending";
function Step({ name, status, info, className = "" }: { name: string; status: Status; info: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <li className={`${status} ${className}`}>
      <strong>{name}</strong>
      <span><i className={`dot ${status}`} />{t(`status.${status}`)}</span>
      <span className="soft">{info}</span>
    </li>
  );
}

/** What the panel shows in the middle of a review. */
function Demo() {
  const { t } = useTranslation();
  return (
    <figure className="demo">
      <div className="demo-window">
        <p className="demo-title"><strong>{t("landing.demo.pull")}</strong> <span className="soft">acme/shop#218</span></p>
        <ol className="demo-flow">
          <Step name={t("landing.demo.checkout")} status="done" info={t("landing.demo.files")} />
          <Step name={t("landing.demo.bugs")} status="done" info={`Claude Code, ${t("landing.demo.one")}`} className="top" />
          <Step name={t("landing.demo.security")} status="done" info={`Codex, ${t("landing.demo.none")}`} className="bottom" />
          <Step name={t("landing.demo.merge")} status="done" info={t("landing.demo.one")} />
          <Step name={t("landing.demo.decision")} status="waiting" info={"\u00a0"} />
          <Step name={t("landing.demo.publish")} status="pending" info="GitHub" />
        </ol>
        <div className="demo-finding">
          <p><span className="severity high">{t("severity.high")}</span> <strong>{t("landing.demo.finding")}</strong></p>
          <p><code className="soft">{t("landing.demo.where")}</code></p>
          <p>{t("landing.demo.why")}</p>
        </div>
      </div>
      <figcaption>{t("landing.demo.caption")}</figcaption>
    </figure>
  );
}

function Languages() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const change = async (id: Locale) => {
    setBusy(true);
    // Without its file, the page stays in the language it was.
    await setLocale(id).catch(() => undefined);
    setBusy(false);
  };
  return (
    <select name="locale" aria-label={t("settings.language.title")} value={locale()} disabled={busy} onChange={(e) => void change(e.target.value as Locale)}>
      {LOCALE_NAMES.map(([id, name]) => <option key={id} value={id} lang={id}>{name}</option>)}
    </select>
  );
}

/** Only of torii.sugomi.dev: who installs Torii elsewhere answers for it there. */
function Legal() {
  const { t } = useTranslation();
  const page = locale() === "pt-BR" ? "pt-br.html" : "";
  return <><a href={`/privacy/${page}`}>{t("landing.footer.privacy")}</a><a href={`/terms/${page}`}>{t("landing.footer.terms")}</a></>;
}

/** What Torii is, for who is not signed in. */
export function Landing() {
  const { t } = useTranslation();
  // A link to a section arrives before the section is here.
  useEffect(() => { document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, []);
  return (
    <div className="landing">
      <a className="skip" href="#main">{t("landing.skip")}</a>
      <div className="bar wrap">
        <a href="#" className="home-link" aria-label={t("landing.home")}><Logo /></a>
        <div className="row"><a className="how-link" href="#how">{t("landing.how")}</a><Languages /><a className="button" href="#signin">{t("landing.signIn")}</a></div>
      </div>
      <main id="main">
        <section className="hero">
          <div className="wrap">
            <div>
              <h1>{t("landing.title")}</h1>
              <p className="lead">{t("landing.about")}</p>
              <p className="go"><a className="slanted" href="#signin">{t("landing.cta")}</a><a href="#how">{t("landing.seeHow")}</a></p>
            </div>
            <svg className="gate" viewBox="0 0 32 27" aria-hidden="true"><path d="M2 1q14 4 28 0v5H2zM5 10h22v4H5zM8 6h4v21H8zM20 6h4v21h-4z" /></svg>
          </div>
          <div className="wrap"><Demo /></div>
        </section>

        <section id="how" className="band paper"><div className="wrap">
          <h2>{t("landing.steps.title")}</h2>
          <ol className="path">
            {(["notice", "read", "decide", "follow"] as const).map((k) => <li key={k}><h3>{t(`landing.steps.${k}`)}</h3><p>{t(`landing.steps.${k}Text`)}</p></li>)}
          </ol>
        </div></section>

        <section className="band"><div className="wrap">
          <h2>{t("landing.video.title")}</h2>
          <p className="lead under">{t("landing.video.text")}</p>
          <video className="film" key={locale()} controls muted playsInline preload="none" poster={`/video/review.${locale()}.jpg`} src={`/video/review.${locale()}.webm`} aria-label={t("landing.video.label")} />
        </div></section>

        <section className="band split-line"><div className="wrap talk">
          <div>
            <h2>{t("landing.talk.title")}</h2>
            <p className="lead">{t("landing.talk.text")}</p>
            <p className="soft">{t("landing.talk.end")}</p>
          </div>
          <div className="chat">
            <p className="message user">{t("landing.demo.ask")}</p>
            <p className="message">{t("landing.demo.reply")}</p>
            <p className="chat-change"><span className="changed">{t("landing.demo.changed")}</span><span className="soft">{t("landing.demo.undo")}</span></p>
          </div>
        </div></section>

        <section className="band lime"><div className="wrap">
          <h2>{t("landing.yours.title")}</h2>
          <div className="trio">
            {(["flow", "language", "autopilot"] as const).map((k) => <div key={k}><h3>{t(`landing.yours.${k}`)}</h3><p>{t(`landing.yours.${k}Text`)}</p></div>)}
          </div>
        </div></section>

        <section className="band"><div className="wrap trust">
          <h2>{t("landing.trust.title")}</h2>
          <dl>
            {(["github", "code", "keys"] as const).map((k) => <div key={k}><dt>{t(`landing.trust.${k}`)}</dt><dd>{t(`landing.trust.${k}Text`)}</dd></div>)}
          </dl>
        </div></section>

        <section className="band end"><div className="wrap">
          <h2>{t("landing.end.title")}</h2>
          <p className="lead">{t(OURS ? "landing.end.invited" : "landing.end.byInvitation")}</p>
          <p className="go"><a className="slanted" href="#signin">{t("landing.cta")}</a>{OURS && <a href={CONTACT}>{t("landing.end.ask")}</a>}</p>
          <p className="soft"><Trans i18nKey="landing.end.own" components={{ a: <a href={SOURCE} /> }} /></p>
        </div></section>
      </main>
      <footer><div className="wrap">
        <span className="soft"><Trans i18nKey="landing.footer.by" components={{ a: <a href="https://sugomi.dev" /> }} /></span>
        <nav className="row" aria-label={t("landing.footer.contact")}><a href={SOURCE}>{t("landing.footer.source")}</a>{OURS && <><Legal /><a href={CONTACT}>{t("landing.footer.contact")}</a></>}</nav>
      </div></footer>
    </div>
  );
}
