import assert from "node:assert/strict";
import { test } from "vitest";
import { DEFAULT_STEPS, type Step, flowOf } from "@torii/shared/flow";
import { checkSteps, stepsOf } from "../src/flows/steps.ts";

const { review, follow } = DEFAULT_STEPS;
const step = (change: Partial<Step> = {}): Step => ({ id: "x", type: "review", label: "Speed", engine: "claude", prompt: "Look.", ...change });

test("every step runs between the checkout and the merge, and the flow stays centered", () => {
  const flow = flowOf("review", [...review, step()]);
  assert.deepEqual(flow.edges.filter((e) => e.from === "checkout").map((e) => e.to), ["bugs", "security", "x"]);
  assert.deepEqual(flow.edges.filter((e) => e.to === "merge").map((e) => e.from), ["bugs", "security", "x"]);
  const y = (id: string) => flow.nodes.find((n) => n.id === id)!.position.y;
  assert.equal(y("checkout"), y("security"));
});

test("the built-in steps keep the AIs chosen before, until the user saves their own", () => {
  assert.deepEqual(stepsOf("review", null, { security: "claude" }).map((s) => s.engine), ["claude", "claude"]);
  assert.deepEqual(stepsOf("review", [step()], { security: "claude" }), [step()]);
});

test("steps that would break a review are refused", () => {
  const refused = (kind: "review" | "follow", steps: Step[], why: RegExp) => assert.throws(() => checkSteps(kind, steps, []), why);
  refused("review", [], /at least one/);
  refused("review", [step({ label: " " })], /needs a name/);
  refused("review", [step({ label: "a, b" })], /comma/);
  refused("review", [step(), step({ id: "y", label: "speed" })], /already/);
  refused("review", [step({ label: "publish" })], /already/);
  refused("review", [step({ prompt: " " })], /look for/);
  refused("review", Array.from({ length: 9 }, (_, i) => step({ label: `s${i}` })), /too many/);
  refused("review", [...review, follow[0]!], /open findings/);
  refused("follow", [follow[1]!], /open findings/);
  assert.equal(checkSteps("follow", [follow[0]!], []).length, 1, "only checking what was open is fine");
});

test("ids are kept or made here, never taken from the browser", () => {
  const [bugs, a, b] = checkSteps("review", [review[0]!, step({ id: "merge" }), step({ id: "bugs", label: "Twice" })], []);
  assert.equal(bugs!.id, "bugs");
  assert.match(a!.id, /^step-/);
  assert.match(b!.id, /^step-/);
  assert.equal(checkSteps("review", [a!], [a!])[0]!.id, a!.id);
});
