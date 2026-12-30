import { ENGINES, ENGINE_NAME, type Engine, type RuledOut, type Thread } from "@torii/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Act } from "../common/act.ts";
import { type AppState, type RunDetail, client, useLogs } from "../common/api.ts";
import { EngineSelect } from "../common/EngineSelect.tsx";
import { locale, tr } from "../common/i18n.ts";
import { canRunAgain } from "./Decision.tsx";
import { FindingView } from "./FindingView.tsx";
import { duration } from "./Graph.tsx";
import { RuledOutView } from "./RuledOutView.tsx";
import { ThreadView } from "./Threads.tsx";

/** What one step of a review did. */
export function StepPanel({ detail, nodeId, engines, act }: { detail: RunDetail; nodeId: string; engines: AppState["engines"]; act: Act }) {
  const { t } = useTranslation();
  const node = detail.run.flow.nodes.find((n) => n.id === nodeId)!;
  const state = detail.nodes.find((n) => n.nodeId === nodeId)!;
  const lines = useLogs(detail.run.id, nodeId);
  const o = state.output;
  const [starting, setStarting] = useState(false);
  const again = canRunAgain(detail, nodeId);
  const [picked, setPicked] = useState<Engine | null>(null);
  const ready = ENGINES.filter((e) => engines[e].ready);
  const free = ready.filter((e) => !engines[e].limited);
  const usable = free.length ? free : ready;
  const engine = picked ?? (usable.includes(node.engine!) ? node.engine! : usable[0]);
  return (
    <section className="panel">
      <div className="row panel-head">
        <h2>{tr(node.label)}</h2>
        {again && engine && (
          <>
            <button disabled={starting} onClick={async () => { setStarting(true); await act(() => client.run.rerun.mutate({ id: detail.run.id, node: nodeId, engine })); setStarting(false); }}>{t("step.runAgain")}</button>
            <label className="row">{t("step.with")} <EngineSelect engines={engines} value={engine} onChange={setPicked} /></label>
          </>
        )}
      </div>
      {again && (engine ? <p className="soft small">{node.type === "recheck" ? t("step.rechecks") : node.type === "verify" ? t("step.verifies") : t("step.replaces", { step: tr(node.label) })}</p>
        : <p className="warning small">{t("step.noAI")} <a href="#settings">{t("common.openSettings")}</a></p>)}
      <p className="soft">
        {t(`status.${state.status}`)}
        {node.engine && ` · ${ENGINE_NAME[node.engine]}`}
        {state.startedAt && state.finishedAt ? ` · ${duration(state.startedAt, state.finishedAt)}` : ""}
        {o?.usage && ` · ${t("step.tokens", { n: (o.usage.inputTokens + o.usage.outputTokens).toLocaleString(locale()) })}`}
      </p>
      {state.error && <p className="error">{tr(state.error)}</p>}
      {node.type === "publish" && o?.url && <p><a href={o.url} target="_blank" rel="noreferrer">{t("common.openOnGitHub")}</a></p>}
      {node.type === "study" && (
        <div className="results">
          <p>{t("knowledge.step")} <a href={`#repos/${detail.run.pull.repo}`}>{t("knowledge.seeOrFix")}</a></p>
          {o && <ul className="notes">{o.notes.map((text: string) => <li key={text}>{text}</li>)}</ul>}
        </div>
      )}
      {node.type === "review" && o && (
        <div className="results">
          <p>{tr(o.summary)}</p>
          <div className="finding-grid">{o.findings.map((f: any, i: number) => <FindingView key={i} f={f} />)}</div>
        </div>
      )}
      {node.type === "recheck" && o && (
        <div className="results">
          {!o.threads.length && <p>{t("thread.none")}</p>}
          <div className="finding-grid">{o.threads.map((thread: Thread) => <ThreadView key={thread.id} t={thread} />)}</div>
        </div>
      )}
      {node.type === "verify" && state.status === "done" && o && (
        <div className="results">
          <p>{o.ruledOut.length ? t("verify.about") : t("verify.none")}</p>
          <div className="finding-grid">{o.ruledOut.map((f: RuledOut) => <RuledOutView key={f.id} f={f} />)}</div>
        </div>
      )}
      <div className="aside">
        {node.prompt && <details><summary>{t("step.instructions")}</summary><p>{tr(node.prompt)}</p></details>}
        {lines.length > 0 && (
        <details open={state.status !== "done" || matchMedia("(min-width: 1300px)").matches} key={`${nodeId}-${state.status === "done"}`}>
          <summary>{t("step.log")}</summary>
          <ol className="log">{lines.map((l) => <li key={l.id} className={l.kind}><time>{new Date(l.at).toLocaleTimeString(locale())}</time><span>{l.kind === "info" || l.kind === "warn" ? tr(l.text) : l.text}</span></li>)}</ol>
        </details>
      )}
      </div>
    </section>
  );
}
