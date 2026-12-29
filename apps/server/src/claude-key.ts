import type { Config } from "./config.ts";
import type { Store } from "./db.ts";
import { Refused } from "./runner-client.ts";
import { open, seal } from "./secrets.ts";

/** The Anthropic API key the user typed in the settings. Stored encrypted, and never sent back to the browser. */
export class ClaudeKey {
  #config: Config;
  #store: Store;
  constructor(config: Config, store: Store) { this.#config = config; this.#store = store; }

  async get(): Promise<string | null> {
    const sealed = await this.#store.setting("claude_key");
    return sealed ? open(this.#config.secretKey, sealed) : null;
  }

  /** The end of the key, enough to tell which one it is. */
  async hint(): Promise<string | null> { return (await this.get())?.slice(-4) ?? null; }

  async save(key: string) {
    // Listing the models is free, and tells a good key from a bad one.
    const response = await fetch(`${this.#config.anthropicUrl}/v1/models?limit=1`, {
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01" }, signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (response?.status === 401) throw new Refused("Anthropic refused this key. Copy it again from the Claude Console.");
    if (!response?.ok) throw new Refused(`Could not check the key with Anthropic${response ? ` (it answered ${response.status})` : ""}. Nothing was saved.`);
    await this.#store.setSetting("claude_key", seal(this.#config.secretKey, key));
  }

  async remove() { await this.#store.removeSetting("claude_key"); }
}
