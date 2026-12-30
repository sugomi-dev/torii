import type { Pull } from "@torii/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCode } from "../common/api.ts";

/** Where a finding is: its review, and if the code of that review is still on this computer. */
export interface Place { runId: string; open: boolean; pull: Pull }

/** The file on GitHub, as it was when it was reviewed. */
export function PlaceLink({ place, path, line }: { place: Place; path: string; line: number | null }) {
  const { t } = useTranslation();
  const { url, repo, headSha } = place.pull;
  const file = `${new URL(url).origin}/${repo}/blob/${headSha}/${path.split("/").map(encodeURIComponent).join("/")}`;
  return <a href={`${file}${line ? `#L${line}` : ""}`} target="_blank" rel="noreferrer" title={t("code.onGitHub")}><code>{path}{line ? `:${line}` : ""}</code></a>;
}

/** The lines around a finding, with what the pull request changed in them. */
export function Code({ place, path, line }: { place: Place; path: string; line: number }) {
  const { t } = useTranslation();
  const [more, setMore] = useState(false);
  const rows = useCode({ id: place.runId, path, line, around: more ? 25 : 4 }, place.open);
  if (!rows) return null;
  return (
    <div className="snippet">
      <div className="snippet-lines" role="group" tabIndex={0} aria-label={t("code.title", { path })}>
        <div>
          {rows.map((r, i) => (
            <div key={i} className={`${r.kind} ${r.number === line ? "here" : ""}`} aria-current={r.number === line || undefined}>
              <span className="number">{r.number}</span>
              <span className="sign">{r.kind === "added" ? "+" : r.kind === "removed" ? "-" : " "}</span>
              <span>{r.text || " "}</span>
            </div>
          ))}
        </div>
      </div>
      <button type="button" className="link small" onClick={() => setMore(!more)}>{t(more ? "code.less" : "code.more")}</button>
    </div>
  );
}
