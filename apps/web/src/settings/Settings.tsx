import { useTranslation } from "react-i18next";
import type { Act } from "../common/act.ts";
import type { AppState } from "../common/api.ts";
import { Email } from "./Email.tsx";
import { Engines } from "./Engines.tsx";
import { GitHub } from "./GitHub.tsx";
import { People } from "./People.tsx";
import { Autopilot, Language, Reviewers } from "./Preferences.tsx";

export function Settings({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  return (
    <main className="settings">
      <div className="title"><h1>{t("settings.title")}</h1><a href="#">{t("settings.back")}</a></div>
      <div className="settings-grid">
        <div>
          <GitHub state={state} act={act} />
          {state.people && <People people={state.people} act={act} />}
        </div>
        <div><Engines state={state} act={act} /></div>
        <div>
          <Reviewers />
          <Autopilot state={state} act={act} />
          {state.email && <Email email={state.email} act={act} />}
          <Language state={state} act={act} />
        </div>
      </div>
    </main>
  );
}
