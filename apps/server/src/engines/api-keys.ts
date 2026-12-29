import { ENGINES, type Engine } from "@torii/shared";
import type { Config } from "../platform/config.ts";
import { Refused } from "../platform/refused.ts";
import { open, seal } from "../platform/secrets.ts";
import type { SettingsRepository } from "../settings/repository.ts";

/** The API keys a user typed in the settings. Stored encrypted, and never sent back to the browser. */
export class ApiKeys {
  #config: Config;
  #settings: SettingsRepository;
  constructor(config: Config, settings: SettingsRepository) { this.#config = config; this.#settings = settings; }

  async get(engine: Engine): Promise<string | null> {
    const sealed = await this.#settings.get(`${engine}_key`);
    return sealed ? open(this.#config.secretKey, sealed) : null;
  }

  /** The end of each key, enough to tell which one it is. */
  async hints(): Promise<Record<Engine, string | null>> {
    return Object.fromEntries(await Promise.all(ENGINES.map(async (e) => [e, (await this.get(e))?.slice(-4) ?? null]))) as Record<Engine, string | null>;
  }

  async save(engine: Engine, key: string) {
    // Listing the models is free, and tells a good key from a bad one.
    const { anthropicUrl, openaiUrl, geminiUrl } = this.#config;
    const check: Record<Engine, [string, Record<string, string>]> = {
      claude: [`${anthropicUrl}/v1/models?limit=1`, { "x-api-key": key, "anthropic-version": "2023-06-01" }],
      codex: [`${openaiUrl}/v1/models`, { authorization: `Bearer ${key}` }],
      gemini: [`${geminiUrl}/v1beta/models?pageSize=1`, { "x-goog-api-key": key }],
    };
    const [url, headers] = check[engine];
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    // Google says 400 to a key that doesn't exist.
    if (response?.status === 401 || (engine === "gemini" && response?.status === 400)) {
      const refused: Record<Engine, () => Refused> = {
        claude: () => new Refused("Anthropic refused this key. Copy it again from the Claude Console."),
        codex: () => new Refused("OpenAI refused this key. Copy it again from the OpenAI Platform."),
        gemini: () => new Refused("Google refused this key. Copy it again from Google AI Studio."),
      };
      throw refused[engine]();
    }
    if (!response?.ok) throw new Refused(`Could not check the key (${response?.status ?? "no answer"}). Nothing was saved.`);
    await this.#settings.set(`${engine}_key`, seal(this.#config.secretKey, key));
  }

  async remove(engine: Engine) { await this.#settings.remove(`${engine}_key`); }
}
