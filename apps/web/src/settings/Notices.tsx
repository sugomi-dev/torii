import { useTranslation } from "react-i18next";
import { setNotices, useNotices } from "../common/notices.ts";

export function Notices() {
  const { t } = useTranslation();
  const state = useNotices();
  if (state === "unsupported") return null;
  return (
    <section>
      <h2>{t("settings.notices.title")}</h2>
      <label className="auto"><input type="checkbox" checked={state === "on"} disabled={state === "blocked"} onChange={(e) => void setNotices(e.target.checked)} /><span>{t("settings.notices.on")}<span className="soft small">{t("settings.notices.about")}</span></span></label>
      {state === "blocked" && <p className="warning">{t("settings.notices.blocked")}</p>}
    </section>
  );
}
