import type { Language } from "@torii/shared";
import type { SettingsRepository } from "./repository.ts";

/** How one user wants the reviews. */
export class Preferences {
  #settings: SettingsRepository;
  #language: string;
  /** `language`: of who did not choose one. */
  constructor(settings: SettingsRepository, language: string | null) { this.#settings = settings; this.#language = language ?? ""; }

  /** What the reviews are written in. "" is the language of the pull request. */
  async language(): Promise<string> { return (await this.#settings.get("language")) ?? this.#language; }
  setLanguage(language: Language) { return this.#settings.set("language", language); }

  /** Whether the autopilot starts turned on when publishing. */
  async autopilot(): Promise<boolean> { return (await this.#settings.get("autopilot")) === "on"; }
  setAutopilot(on: boolean) { return this.#settings.set("autopilot", on ? "on" : "off"); }
}
