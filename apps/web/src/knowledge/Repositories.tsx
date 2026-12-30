import { useTranslation } from "react-i18next";
import type { Act } from "../common/act.ts";
import { useRepositories } from "../common/api.ts";
import { Notes } from "./Notes.tsx";

/** What Torii knows about the repositories: all of them, or the notes of one. */
export function Repositories({ repo, act }: { repo: string | null; act: Act }) {
  const { t } = useTranslation();
  const repos = useRepositories();
  if (repo) return <Notes key={repo} repo={repo} act={act} />;
  return (
    <main className="settings knowledge">
      <div className="title"><h1>{t("knowledge.title")}</h1><a href="#">{t("settings.back")}</a></div>
      <p className="soft">{t("knowledge.about")}</p>
      {repos?.length === 0 && <p>{t("knowledge.none")}</p>}
      <ul className="accounts">
        {repos?.map((r) => <li key={r.repo}><a href={`#repos/${r.repo}`}><strong>{r.repo}</strong></a><span className="soft small">{t("knowledge.count", { count: r.notes })}</span></li>)}
      </ul>
    </main>
  );
}
