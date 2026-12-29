import type { TFunction } from "i18next";
import { Background, Handle, type Node, type NodeProps, Position, ReactFlow, ReactFlowProvider, useReactFlow } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { useEffect, useMemo, useState } from "react";
import { ENGINE_NAME, type FlowNode, type NodeState } from "@torii/shared";
import type { RunDetail } from "./api.ts";
import { tr } from "./i18n.ts";

/** Also in style.css. Fixed, so the graph can be fitted before anything is measured. */
const SIZE = { width: 190, height: 88 };

export function duration(from: number, to: number) {
  const s = Math.max(0, Math.round((to - from) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return active ? Math.max(now, Date.now()) : now;
}

function result(t: TFunction, node: FlowNode, state: NodeState): string | null {
  const o = state.output;
  if (!o || state.status === "pending" || state.status === "skipped") return null;
  if (node.type === "checkout") return `${t("run.files", { count: o.files })}  +${o.additions} -${o.deletions}`;
  if (node.type === "publish") return t("run.onGitHub");
  if (node.type === "recheck") return t("run.threads", { count: o.threads.length });
  if (o.threads?.length && !o.findings?.length) return t("run.threads", { count: o.threads.length });
  return t("run.findings", { count: o.findings?.length ?? 0 });
}

type StepNode = Node<{ node: FlowNode; state: NodeState }, "step">;

function Step({ data: { node, state }, selected }: NodeProps<StepNode>) {
  const { t } = useTranslation();
  const running = state.status === "running";
  const now = useNow(running);
  const info = result(t, node, state);
  return (
    <div className={`step ${state.status} ${selected ? "selected" : ""}`}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <strong>{tr(node.label)}</strong>
      <span className="step-status">
        <i className={`dot ${state.status}`} />
        {t(`status.${state.status}`)}
        {state.startedAt && node.type !== "approval" ? ` ${duration(state.startedAt, state.finishedAt ?? now)}` : ""}
      </span>
      <span className="soft">{info ?? (node.engine ? ENGINE_NAME[node.engine] : "\u00a0")}</span>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}

const FIT = { padding: 0.06, maxZoom: 1 };
const nodeTypes = { step: Step };

function Canvas({ detail, selected, onSelect }: { detail: RunDetail; selected: string; onSelect: (id: string) => void }) {
  const { run, nodes: states } = detail;
  const { fitView } = useReactFlow();
  useEffect(() => {
    const fit = () => void fitView(FIT);
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [fitView]);

  const nodes = useMemo<StepNode[]>(() => run.flow.nodes.map((node) => ({
    id: node.id, type: "step", ...SIZE, measured: SIZE, position: node.position, selected: node.id === selected,
    data: { node, state: states.find((s) => s.nodeId === node.id)! }, ariaLabel: tr(node.label),
  })), [run.flow, states, selected]);
  const edges = useMemo(() => run.flow.edges.map((e) => {
    const [from, to] = [e.from, e.to].map((id) => states.find((s) => s.nodeId === id)!.status);
    return { id: `${e.from}-${e.to}`, source: e.from, target: e.to, animated: to === "running", className: from === "done" ? "passed" : "" };
  }), [run.flow, states]);

  return (
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodeClick={(_, n) => onSelect(n.id)}
      onNodesChange={(changes) => { for (const c of changes) if (c.type === "select" && c.selected) onSelect(c.id); }}
      nodesDraggable={false} nodesConnectable={false} deleteKeyCode={null} fitView fitViewOptions={FIT} minZoom={0.2} zoomOnScroll={false} preventScrolling={false} forceColorMode="dark">
      <Background gap={24} />
    </ReactFlow>
  );
}

export const Graph = (props: Parameters<typeof Canvas>[0]) => <ReactFlowProvider><Canvas {...props} /></ReactFlowProvider>;
