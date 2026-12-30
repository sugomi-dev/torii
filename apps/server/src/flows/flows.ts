import type { FlowKind, Step } from "@torii/shared/flow";
import type { SettingsRepository } from "../settings/repository.ts";
import { checkSteps, stepsOf } from "./steps.ts";

/** The reviewing steps the user chose for each kind of flow. */
export class Flows {
  #settings: SettingsRepository;
  constructor(settings: SettingsRepository) { this.#settings = settings; }

  async #saved(kind: FlowKind): Promise<Step[] | null> { return JSON.parse((await this.#settings.get(`flow_${kind}`)) ?? "null"); }

  /** The steps of the next reviews. Those in progress keep the flow they started with. */
  async steps(kind: FlowKind): Promise<Step[]> {
    return stepsOf(kind, await this.#saved(kind));
  }
  /** `custom`: they are not the built-in ones. */
  async state(kind: FlowKind) { return { steps: await this.steps(kind), custom: (await this.#saved(kind)) !== null }; }

  async save(kind: FlowKind, steps: Step[]) { await this.#settings.set(`flow_${kind}`, JSON.stringify(checkSteps(kind, steps, await this.steps(kind)))); }
  async reset(kind: FlowKind) { await this.#settings.remove(`flow_${kind}`); }
}
