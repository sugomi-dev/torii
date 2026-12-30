import type { Finding } from "@torii/shared";
import { useTranslation } from "react-i18next";
import { tr } from "../common/i18n.ts";
import { Code, type Place, PlaceLink } from "./Code.tsx";

export function FindingView({ f, changed, place }: { f: Pick<Finding, "path" | "line" | "severity" | "title" | "body"> & Partial<Finding>; changed?: boolean; place?: Place }) {
  const { t } = useTranslation();
  return (
    <div className="finding">
      <div className="finding-head">
        <span className={`severity ${f.severity}`}>{t(`severity.${f.severity}`)}</span>
        {f.id && <span className="soft small">{f.id}</span>}
        <strong>{f.title}</strong>
        {changed && <span className="changed small">{t("finding.changed")}</span>}
      </div>
      {f.path && place ? <PlaceLink place={place} path={f.path} line={f.line} /> : f.path && <code>{f.path}{f.line ? `:${f.line}` : ""}</code>}
      <p>{f.body}</p>
      {place && f.path && f.line && <Code key={`${f.path}:${f.line}`} place={place} path={f.path} line={f.line} />}
      {f.adjusted && <p className="soft small">{t("finding.adjusted", { from: t(`severity.${f.adjusted.from}`), reason: f.adjusted.reason })}</p>}
      {f.source && <p className="soft small">{t("finding.by", { source: f.source.split(", ").map(tr).join(", ") })}{f.inline === false ? `. ${t("finding.notInline")}` : ""}</p>}
    </div>
  );
}
