import { ENGINES, ENGINE_NAME, type Engine } from "@torii/shared";
import { useTranslation } from "react-i18next";
import type { AppState } from "./api.ts";

export function EngineSelect({ id, label, engines, value, onChange, disabled }: { id?: string; label?: string; engines: AppState["engines"]; value: Engine; onChange: (engine: Engine) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <select id={id} aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Engine)}>
      {ENGINES.map((e) => <option key={e} value={e} disabled={!engines[e].ready}>{engines[e].limited ? t("common.noUsage", { name: ENGINE_NAME[e] }) : engines[e].ready ? ENGINE_NAME[e] : t("common.notConnected", { name: ENGINE_NAME[e] })}</option>)}
    </select>
  );
}
