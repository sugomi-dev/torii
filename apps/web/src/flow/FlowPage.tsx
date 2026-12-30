import { Background, Handle, type Node, type NodeProps, Position, ReactFlow, ReactFlowProvider } from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ENGINES, ENGINE_NAME, type Engine, type FlowNode } from "@torii/shared";
import { FLOW_KINDS, type FlowKind, STEP_LIMITS, type Step, flowOf, isReviewer, verifyStep } from "@torii/shared/flow";
import type { Act } from "../common/act.ts";
import { type AppState, client, refreshState } from "../common/api.ts";
import { FIT, SIZE, graphHeight, useFit } from "../common/canvas.ts";
import { useDraft } from "../common/drafts.ts";
import { EngineSelect } from "../common/EngineSelect.tsx";
import { tr } from "../common/i18n.ts";

/** The place in the graph to add a step. Not a step itself. */
const ADD = "add";
const PRESETS = ["performance", "tests", "breaking", "blank"] as const;

type EditNode = Node<{ node: FlowNode | null }, "edit">;

function Box({ data: { node }, selected }: NodeProps<EditNode>) {
  const { t } = useTranslation();
  if (!node) return <div className={`step add ${selected ? "selected" : ""}`}><strong>+ {t("flow.add")}</strong></div>;
  return (
    <div className={`step ${node.engine ? "" : "fixed"} ${selected ? "selected" : ""}`}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <strong>{tr(node.label) || t("flow.unnamed")}</strong>
      <span className="soft">{node.engine ? ENGINE_NAME[node.engine] : t("flow.always")}</span>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
const nodeTypes = { edit: Box };

function Canvas({ kind, steps, selected, onSelect }: { kind: FlowKind; steps: Step[]; selected: string; onSelect: (id: string) => void }) {
  const { t } = useTranslation();
  const full = steps.length >= STEP_LIMITS.steps;
  const rows = steps.filter(isReviewer).length + (full ? 0 : 1);
  const flow = useMemo(() => flowOf(kind, steps), [kind, steps]);
  const nodes = useMemo<EditNode[]>(() => {
    const box = (id: string, position: { x: number; y: number }, node: FlowNode | null, name: string): EditNode => ({
      id, type: "edit", ...SIZE, measured: SIZE, position, selected: id === selected, data: { node }, ariaLabel: name,
    });
    const last = flow.nodes.filter(isReviewer).at(-1);
    return [
      ...flow.nodes.map((n) => box(n.id, n.position, n, tr(n.label))),
      ...(full ? [] : [box(ADD, { x: last?.position.x ?? 260, y: last ? last.position.y + 110 : 0 }, null, t("flow.add"))]),
    ];
  }, [flow, selected, full, t]);
  useFit(nodes);
  const edges = useMemo(() => flow.edges.map((e) => ({ id: `${e.from}-${e.to}`, source: e.from, target: e.to })), [flow]);

  return (
    <div className="graph" style={{ height: graphHeight(rows) }}>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodeClick={(_, n) => onSelect(n.id)}
        onNodesChange={(changes) => { for (const c of changes) if (c.type === "select" && c.selected) onSelect(c.id); }}
        nodesDraggable={false} nodesConnectable={false} deleteKeyCode={null} fitView fitViewOptions={FIT} minZoom={0.2} zoomOnScroll={false} preventScrolling={false} forceColorMode="dark">
        <Background gap={24} />
      </ReactFlow>
    </div>
  );
}

function StepForm({ step, engines, only, change, remove }: { step: Step; engines: AppState["engines"]; only: boolean; change: (part: Partial<Step>) => void; remove: () => void }) {
  const { t } = useTranslation();
  const review = step.type === "review";
  return (
    <section className="step-form">
      <h2>{tr(step.label) || t("flow.unnamed")}</h2>
      {!review ? <p className="soft">{t(step.type === "verify" ? "flow.verifyAbout" : "flow.recheckAbout")}</p> : (
        <div className="field">
          <label htmlFor="step-name">{t("flow.name")}</label>
          <input id="step-name" type="text" required maxLength={STEP_LIMITS.label} value={step.label} onChange={(e) => change({ label: e.target.value })} />
          <p className="soft small">{t("flow.nameHint")}</p>
        </div>
      )}
      <div className="field">
        <label htmlFor="step-engine">{t("flow.engine")}</label>
        <EngineSelect id="step-engine" engines={engines} value={step.engine} onChange={(engine) => change({ engine })} />
        <p className="soft small">{step.type === "verify" && `${t("flow.verifyEngineHint")} `}{t("flow.engineHint")}</p>
      </div>
      {review && (
        <div className="field">
          <label htmlFor="step-prompt">{t("flow.prompt")}</label>
          <textarea id="step-prompt" required rows={6} maxLength={STEP_LIMITS.prompt} value={step.prompt} placeholder={t("flow.promptPlaceholder")} onChange={(e) => change({ prompt: e.target.value })} />
          <p className="soft small">{t("flow.promptHint")}</p>
        </div>
      )}
      {step.type !== "recheck" && <div className="row"><button type="button" className="quiet" disabled={only} title={only ? t("flow.onlyOne") : undefined} onClick={remove}>{t("flow.remove")}</button></div>}
    </section>
  );
}

function Add({ add, addVerify }: { add: (label: string, prompt: string) => void; addVerify: (() => void) | null }) {
  const { t } = useTranslation();
  return (
    <section className="step-form">
      <h2>{t("flow.add")}</h2>
      <p className="soft">{t("flow.addAbout")}</p>
      <ul className="presets">
        {addVerify && <li><button type="button" onClick={addVerify}><strong>{t("flow.verify")}</strong><span className="soft small">{t("flow.verifyShort")}</span></button></li>}
        {PRESETS.map((p) => (
          <li key={p}>
            <button type="button" onClick={() => (p === "blank" ? add("", "") : add(t(`flow.presets.${p}.label`), t(`flow.presets.${p}.prompt`)))}>
              <strong>{t(`flow.presets.${p}.label`)}</strong><span className="soft small">{t(`flow.presets.${p}.about`)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Editor({ kind, state, act }: { kind: FlowKind; state: AppState; act: Act }) {
  const { t } = useTranslation();
  const { steps: saved, custom } = state.flows[kind];
  // The built-in texts are shown translated. What the user didn't touch is saved as it was.
  const shown = useMemo(() => saved.map((s) => ({ ...s, label: tr(s.label), prompt: tr(s.prompt) })), [saved]);
  const [draft, setDraft] = useDraft<Step[] | null>(`flow-${kind}`, null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const steps = draft ?? shown;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(shown);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const flow = flowOf(kind, steps);
  const selected = picked === ADD || flow.nodes.some((n) => n.id === picked) ? picked! : steps[0]!.id;
  const step = steps.find((s) => s.id === selected);
  const fixed = flow.nodes.find((n) => n.id === selected && !n.engine);
  const reviewers = steps.filter((s) => s.type === "review").length;

  const add = (label: string, prompt: string) => {
    const id = `new-${crypto.randomUUID()}`;
    const engine = ENGINES.find((e) => state.engines[e].ready && !state.engines[e].limited) ?? "claude";
    setDraft([...steps, { id, type: "review", label, prompt, engine }]);
    setPicked(id);
  };
  /** Another AI than the one that finds the most, if there is one: nobody doubts their own work well. */
  const addVerify = () => {
    const load = (e: Engine) => steps.filter((s) => s.type === "review" && s.engine === e).length;
    const ready = ENGINES.filter((e) => state.engines[e].ready);
    const step = verifyStep([...(ready.length ? ready : ENGINES)].sort((a, b) => load(a) - load(b))[0]!);
    setDraft([...steps, { ...step, label: tr(step.label) }]);
    setPicked(step.id);
  };
  const commit = async (work: () => Promise<unknown>) => {
    setBusy(true);
    if (await act(async () => { await work(); await refreshState(); })) { setDraft(null); setPicked(null); }
    setBusy(false);
  };
  const save = () => commit(() => client.flow.save.mutate({
    kind, steps: steps.map((s) => {
      const before = saved.find((x) => x.id === s.id);
      return before ? { ...s, label: s.label === tr(before.label) ? before.label : s.label, prompt: s.prompt === tr(before.prompt) ? before.prompt : s.prompt } : s;
    }),
  }));

  return (
    <form className="flow" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <p className="soft">{t(`flow.about.${kind}`)}</p>
      <div className="flow-map">
        <ReactFlowProvider><Canvas kind={kind} steps={steps} selected={selected} onSelect={setPicked} /></ReactFlowProvider>
        <div className="row save">
          <button className="primary" disabled={busy || !dirty}>{t("flow.save")}</button>
          {dirty && <button type="button" className="quiet" disabled={busy} onClick={() => { setDraft(null); setPicked(null); }}>{t("flow.discard")}</button>}
          {custom && !dirty && <button type="button" className="quiet" disabled={busy} onClick={() => { if (confirm(t("flow.resetConfirm"))) void commit(() => client.flow.reset.mutate({ kind })); }}>{t("flow.reset")}</button>}
          <span className={dirty ? "warning small" : "soft small"}>{t(dirty ? "flow.unsaved" : "flow.applies")}</span>
        </div>
      </div>
      {step ? (
        <StepForm key={step.id} step={step} engines={state.engines} only={kind === "review" && step.type === "review" && reviewers === 1}
          change={(part) => setDraft(steps.map((s) => (s.id === step.id ? { ...s, ...part } : s)))}
          remove={() => { setDraft(steps.filter((s) => s.id !== step.id)); setPicked(null); }} />
      ) : fixed ? <section className="step-form"><h2>{tr(fixed.label)}</h2><p className="soft">{t(`flow.fixed.${fixed.type as "checkout"}`)}</p></section>
        : <Add add={add} addVerify={kind === "review" && !steps.some((s) => s.type === "verify") ? addVerify : null} />}
    </form>
  );
}

export function FlowPage({ state, act }: { state: AppState; act: Act }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<FlowKind>("review");
  return (
    <main>
      <div className="title"><h1>{t("flow.title")}</h1><a href="#">{t("settings.back")}</a></div>
      <div className="row" role="group" aria-label={t("flow.title")}>
        {FLOW_KINDS.map((k) => <button key={k} className="quiet" aria-current={k === kind ? "true" : undefined} onClick={() => setKind(k)}>{t(`flow.kind.${k}`)}</button>)}
      </div>
      <Editor key={kind} kind={kind} state={state} act={act} />
    </main>
  );
}
