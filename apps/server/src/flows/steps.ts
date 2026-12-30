import { randomUUID } from "node:crypto";
import type { Engine, Flow } from "@torii/shared";
import { DEFAULT_STEPS, FIXED_LABELS, type FlowKind, STEP_LIMITS, type Step, isReviewer, verifyStep } from "@torii/shared/flow";
import { Refused } from "../platform/refused.ts";

/** The steps to use: the user's, or the built-in ones. */
export function stepsOf(kind: FlowKind, saved: Step[] | null): Step[] {
  return saved ?? DEFAULT_STEPS[kind].map((s) => ({ ...s }));
}

/**
 * What the user sent, ready to save. The name tells whose a finding is, in a list separated by commas, so it
 * has to be unique and without them. A step that is new gets its id here.
 */
export function checkSteps(kind: FlowKind, sent: Step[], current: Step[]): Step[] {
  if (sent.length > STEP_LIMITS.steps) throw new Refused("There are too many steps.");
  const known = new Map([...DEFAULT_STEPS[kind], ...current].map((s) => [s.id, s.type]));
  const names = new Set(FIXED_LABELS.map((l) => l.toLowerCase()));
  const ids = new Set<string>();
  const steps = sent.map((sentStep): Step => {
    const s = sentStep.type === "verify" ? verifyStep(sentStep.engine) : sentStep;
    const label = s.label.replace(/\s+/g, " ").trim();
    const prompt = s.type === "review" ? s.prompt.trim() : "";
    if (!label) throw new Refused("Every step needs a name.");
    if (label.includes(",")) throw new Refused("The name of a step can't have a comma.");
    if (names.has(label.toLowerCase())) throw new Refused(`There is already a step called ${label}.`);
    names.add(label.toLowerCase());
    if (s.type === "review" && !prompt) throw new Refused(`Say what ${label} should look for.`);
    if (s.type === "verify") return s;
    const id = known.get(s.id) === s.type && !ids.has(s.id) ? s.id : `step-${randomUUID().slice(0, 8)}`;
    ids.add(id);
    return { id, type: s.type, label, engine: s.engine, prompt };
  });
  // The follow-up is there to check what was open; without that step nothing would ever be closed.
  const rechecks = steps.filter((s) => s.type === "recheck").length;
  if (rechecks !== (kind === "follow" ? 1 : 0)) throw new Refused("The step that checks the open findings can't be removed or added.");
  if (kind === "follow" && steps.some((s) => s.type === "verify")) throw new Refused("Only the first review can check its findings.");
  if (kind === "review" && !steps.some(isReviewer)) throw new Refused("A review needs at least one step.");
  return steps;
}

/** With another AI in one step. The model goes, because it belongs to the AI that left. */
export function withEngine(flow: Flow, nodeId: string, engine: Engine): Flow {
  return { ...flow, nodes: flow.nodes.map((n) => (n.id !== nodeId || n.engine === engine ? n : { ...n, engine, model: undefined })) };
}
