import { isReviewer } from "@torii/shared/flow";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Act } from "../common/act.ts";
import { type AppState, client, useRun } from "../common/api.ts";
import { graphHeight } from "../common/canvas.ts";
import { tr } from "../common/i18n.ts";
import { Decision } from "./Decision.tsx";
import { Graph } from "./Graph.tsx";
import { StepPanel } from "./StepPanel.tsx";

export function RunView({ id, state, act, start }: { id: string; state: AppState; act: Act; start: (repo: string, number: number) => void }) {
  const { t } = useTranslation();
  const { data: detail, error } = useRun(id);
  const [picked, setPicked] = useState<string | null>(null);
  if (!detail) return <main className="empty">{error ? <p className="error">{tr(error.message)}</p> : <p className="soft">{t("common.loading")}</p>}</main>;
  const { run, nodes } = detail;
  const { pull } = run;
  // Follow the action until the user picks a step.
  const follow = nodes.find((n) => n.status === "waiting") ?? nodes.find((n) => n.status === "running") ?? nodes.find((n) => n.status === "failed")
    ?? run.flow.nodes.map((n) => nodes.find((s) => s.nodeId === n.id)!).findLast((n) => n.status === "done") ?? nodes[0]!;
  const selected = picked ?? follow.nodeId;
  const isOpen = run.status === "running" || run.status === "waiting";
  return (
    <main>
      <div className="title">
        <div>
          <a className="soft" href={pull.url} target="_blank" rel="noreferrer">{pull.repo}#{pull.number}</a>
          <h1>{pull.title}</h1>
          <p className="soft small">{t("common.by", { author: pull.author })} · {pull.headSha.slice(0, 7)} · {detail.openThreads ? t("follow.waiting", { count: detail.openThreads }) : t(`status.${run.status}`)} · <a href={`#repos/${pull.repo}`}>{t("knowledge.link")}</a></p>
          {detail.rounds.length > 1 && <p className="row small">{t("follow.rounds")} {detail.rounds.map((r, i) => <a key={r.id} href={`#${r.id}`} aria-current={r.id === id ? "page" : undefined} title={t(`status.${r.status}`)}>{i + 1}</a>)}</p>}
        </div>
        <div className="row">
          {isOpen ? <button className="quiet" onClick={() => void act(() => client.run.cancel.mutate({ id }))}>{t("run.cancel")}</button>
            : <button className="quiet" title={detail.openThreads ? t("follow.checkHint") : undefined} onClick={() => start(pull.repo, pull.number)}>{detail.openThreads ? t("follow.check") : t("run.again")}</button>}
          {detail.openThreads > 0 && <label title={t("auto.about")}><input type="checkbox" checked={!!detail.auto} onChange={(e) => { const on = e.target.checked; void act(() => client.run.setAuto.mutate({ id, on })); }} /> {t("auto.short")}</label>}
          {detail.openThreads > 0 && <button className="quiet" onClick={() => void act(() => client.run.stopFollowing.mutate({ id }))}>{t("follow.stop")}</button>}
          <a className="button neutral" href="#" title={t("run.closeHint")}>{t("run.close")}</a>
        </div>
      </div>
      {error && <p className="error">{tr(error.message)}</p>}
      <div className="graph" style={{ height: graphHeight(run.flow.nodes.filter(isReviewer).length) }}><Graph detail={detail} selected={selected} onSelect={setPicked} /></div>
      {run.flow.nodes.find((n) => n.id === selected)?.type === "approval"
        ? <Decision key={id} autopilot={state.autopilot} detail={detail} engines={state.engines} act={act} show={setPicked} />
        : <StepPanel key={selected} detail={detail} nodeId={selected} engines={state.engines} act={act} />}
    </main>
  );
}
