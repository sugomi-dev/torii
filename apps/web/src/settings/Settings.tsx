import { useTranslation } from "react-i18next";
import { type Act, useBusy } from "../common/act.ts";
import { type AppState, client } from "../common/api.ts";
import { Notices } from "./Notices.tsx";
import { Autopilot, Language, Requests, Reviewers } from "./Preferences.tsx";
import { Tools } from "./Tools.tsx";

export function Settings({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [busy, run] = useBusy(act);
  return (
    <main className="settings">
      <div className="title">
        <h1>{t("settings.title")}</h1>
        <div className="row"><button className="quiet" disabled={busy} onClick={() => void run(() => client.checkNow.mutate())}>{t("settings.tools.checkAgain")}</button><a href="#">{t("settings.back")}</a></div>
      </div>
      <p className="soft">{t("settings.tools.intro")}</p>
      <div className="settings-grid">
        <div>
          <Tools names={["gh", "git"]} state={state} act={act} />
          <Requests state={state} act={act} />
          <Notices />
          <Language state={state} act={act} />
        </div>
        <div>
          <Tools names={["claude", "codex"]} state={state} act={act} />
          <Reviewers />
          <Autopilot state={state} act={act} />
        </div>
      </div>
    </main>
  );
}
