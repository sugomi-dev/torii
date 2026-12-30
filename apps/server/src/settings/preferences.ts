import type { Language } from "@torii/shared";
import type { SettingsRepository } from "./repository.ts";

/** How the user wants the reviews. */
export class Preferences {
  #settings: SettingsRepository;
  constructor(settings: SettingsRepository) { this.#settings = settings; }

  async #on(key: string) { return (await this.#settings.get(key)) === "on"; }
  #turn(key: string, on: boolean) { return this.#settings.set(key, on ? "on" : "off"); }

  /** What the reviews are written in. "" is the language of the pull request. */
  async language(): Promise<string> { return (await this.#settings.get("language")) ?? ""; }
  setLanguage(language: Language) { return this.#settings.set("language", language); }

  /** Whether the autopilot starts turned on when publishing. */
  autopilot() { return this.#on("autopilot"); }
  setAutopilot(on: boolean) { return this.#turn("autopilot", on); }

  /** Also reviews what was asked from the teams of the user. */
  teams() { return this.#on("teams"); }
  setTeams(on: boolean) { return this.#turn("teams", on); }
}
