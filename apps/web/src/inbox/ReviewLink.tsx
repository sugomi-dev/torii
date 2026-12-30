import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { client } from "../common/api.ts";

/** Reviews a pull request by its link, even one nobody asked the user to review. */
export function ReviewLink({ act, label }: { act: Act; label: string }) {
  const { t } = useTranslation();
  const [link, setLink] = useState("");
  const [busy, run] = useBusy(act);
  const start = () => run(async () => { location.hash = (await client.run.startLink.mutate({ link: link.trim() })).id; });
  return (
    <form className="review-link" onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <label htmlFor="pull-link" className="small">{label}</label>
      <div className="row">
        <input id="pull-link" type="url" required autoComplete="off" value={link} placeholder="https://github.com/acme/shop/pull/218" onChange={(e) => setLink(e.target.value)} />
        <button disabled={busy || !link.trim()}>{busy ? t("home.starting") : t("home.review")}</button>
      </div>
    </form>
  );
}
