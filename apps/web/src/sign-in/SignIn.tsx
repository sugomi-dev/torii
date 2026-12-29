import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { checkSignIn, startSignIn } from "../common/api.ts";
import { Logo } from "../common/Logo.tsx";

type SignInError = "uninvited" | "signin";

/** The user types a code on GitHub, and this page notices when it is done. */
function CodeSignIn({ fail }: { fail: (error: SignInError | null) => void }) {
  const { t } = useTranslation();
  const [started, setStarted] = useState<Awaited<ReturnType<typeof startSignIn>> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!started) return;
    let timer = 0;
    let gone = false;
    const wait = (seconds: number) => { timer = window.setTimeout(() => void check(seconds), seconds * 1000); };
    const check = async (seconds: number) => {
      // A connection that failed is worth another try.
      const answer = await checkSignIn().catch(() => ({ result: "pending" as const, interval: undefined }));
      if (gone) return;
      if (answer.result === "pending") wait(answer.interval ?? seconds);
      // Whoever followed a link to a review goes on to it.
      else if (answer.result === "ok") { if (location.hash === "#signin") location.assign("/"); else location.reload(); }
      else { setStarted(null); fail(answer.result); }
    };
    // One second more than GitHub asks for, because it punishes who comes early.
    wait(started.interval + 1);
    return () => { gone = true; clearTimeout(timer); };
  }, [started, fail]);
  const begin = async () => {
    setBusy(true);
    fail(null);
    try { setStarted(await startSignIn()); } catch { fail("signin"); }
    setBusy(false);
  };
  if (!started) return <button className="primary" disabled={busy} onClick={() => void begin()}>{t("welcome.signIn")}</button>;
  return (
    <div className="code">
      <p>{t("welcome.typeCode")}</p>
      <p className="row"><output>{started.code}</output><button className="quiet" onClick={() => void navigator.clipboard.writeText(started.code)}>{t("welcome.copy")}</button></p>
      <a className="button" href={started.url} target="_blank" rel="noreferrer">{t("welcome.openGitHub")}</a>
      <p className="soft small">{t("welcome.waiting")}</p>
    </div>
  );
}

export function SignIn() {
  const { t } = useTranslation();
  const [error, setError] = useState<SignInError | null>(null);
  return (
    <main className="signin">
      <a href="#" className="home-link" aria-label={t("landing.home")}><Logo /></a>
      <h1>{t("welcome.title")}</h1>
      {error && <p className="error">{t(`welcome.errors.${error}`)}</p>}
      <p>{t("welcome.about")}</p>
      <ul className="permissions">
        <li>{t("welcome.canReview")}</li>
        <li>{t("welcome.canRead")}</li>
      </ul>
      <p>{t("welcome.choose")}</p>
      <CodeSignIn fail={setError} />
    </main>
  );
}
