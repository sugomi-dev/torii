import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { client } from "../common/api.ts";

/** Reviews a pull request by its link, even one nobody asked the user to review. */
export function ReviewLink({ act, label }: { act: Act; label: string }) {
  const { t } = useTranslation();
  const [link, setLink] = useState("");
  /** The repository where GitHub would not take the review. */
  const [closed, setClosed] = useState<string | null>(null);
  const [busy, run] = useBusy(act);
  const start = (anyway: boolean) => run(async () => {
    const { id, repo } = await client.run.startLink.mutate({ link: link.trim(), anyway });
    if (id) location.hash = id; else setClosed(repo);
  });
  return (
    <form className="review-link" onSubmit={(e) => { e.preventDefault(); void start(false); }}>
      <label htmlFor="pull-link" className="small">{label}</label>
      <div className="row">
        <input id="pull-link" type="url" required autoComplete="off" value={link} placeholder="https://github.com/acme/shop/pull/218" onChange={(e) => { setLink(e.target.value); setClosed(null); }} />
        <button disabled={busy || !link.trim()}>{busy ? t("home.starting") : t("home.review")}</button>
      </div>
      {closed && (
        <div role="status">
          <p className="small">{t("home.closed", { repo: closed })}</p>
          <button type="button" disabled={busy} onClick={() => void start(true)}>{t("home.reviewAnyway")}</button>
        </div>
      )}
    </form>
  );
}
