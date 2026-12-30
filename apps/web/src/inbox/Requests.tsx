import { useTranslation } from "react-i18next";
import type { AppState } from "../common/api.ts";
import { ago } from "./ago.ts";

type Pull = AppState["pulls"][number];

/** Pull requests that can be reviewed, one in each line. */
export function Requests({ pulls, now, busy, start }: { pulls: Pull[]; now: number; busy: string | null; start: (pull: Pull) => void }) {
  const { t } = useTranslation();
  return (
    <ul className="requests">
      {pulls.map((p) => {
        const key = `${p.repo}#${p.number}`;
        return (
          <li key={key}>
            <div>
              <strong>{p.title}</strong>
              <span className="soft small"><a href={p.url} target="_blank" rel="noreferrer">{key}</a> · {t("common.by", { author: p.author })}{p.updatedAt > 0 && ` · ${ago(p.updatedAt, now)}`}</span>
            </div>
            <button className="primary" aria-label={`${t("home.review")}: ${p.title}`} disabled={!!busy} onClick={() => start(p)}>{busy === key ? t("home.starting") : t("home.review")}</button>
          </li>
        );
      })}
    </ul>
  );
}
