import type { RuledOut } from "@torii/shared";
import { useTranslation } from "react-i18next";
import type { Place } from "./Code.tsx";
import { FindingView } from "./FindingView.tsx";

/** A finding that the check turned down, with the reason. */
export function RuledOutView({ f, place, restore }: { f: RuledOut; place?: Place; restore?: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="ruled-out">
      <p><strong>{t("verify.why")}</strong> {f.reason}</p>
      <FindingView f={f} place={place} />
      {restore && <div><button type="button" className="quiet" aria-label={`${t("verify.restore")}: ${f.title}`} onClick={restore}>{t("verify.restore")}</button></div>}
    </div>
  );
}
