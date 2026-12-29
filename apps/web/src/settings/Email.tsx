import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { type AppState, client } from "../common/api.ts";
import { locale } from "../common/i18n.ts";

/** Notices of the reviews, at an address that has to be confirmed. */
export function Email({ email, act }: { email: NonNullable<AppState["email"]>; act: Act }) {
  const { t } = useTranslation();
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [busy, run] = useBusy(act);
  return (
    <section>
      <h2>{t("settings.email.title")}</h2>
      <p className="soft">{t("settings.email.about")}</p>
      {email.address && <>
        <p><Trans i18nKey="settings.email.on" values={{ address: email.address }} components={{ b: <strong /> }} shouldUnescape /></p>
        <div className="row"><button className="quiet" disabled={busy} onClick={() => void run(() => client.settings.stopEmail.mutate())}>{t("settings.email.stop")}</button></div>
      </>}
      {!email.address && (
        <form onSubmit={(e) => { e.preventDefault(); void run(() => client.settings.askEmail.mutate({ address: address.trim(), locale: locale() })); }}>
          <label htmlFor="email">{t("settings.email.address")}</label>
          <div className="row">
            <input id="email" type="email" autoComplete="email" required value={address} onChange={(e) => setAddress(e.target.value)} />
            <button disabled={busy || !address.trim()}>{t("settings.email.send")}</button>
          </div>
        </form>
      )}
      {!email.address && email.pending && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await run(() => client.settings.confirmEmail.mutate({ code }))) { setCode(""); setAddress(""); } }}>
          <label htmlFor="email-code">{t("settings.email.code", { address: email.pending })}</label>
          <div className="row">
            <input id="email-code" type="text" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} />
            <button className="primary" disabled={busy || !code.trim()}>{t("settings.email.confirm")}</button>
          </div>
        </form>
      )}
    </section>
  );
}
