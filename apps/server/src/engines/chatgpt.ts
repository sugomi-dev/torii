import { createHash, createPublicKey, randomUUID, verify } from "node:crypto";
import type { Config } from "../platform/config.ts";
import { Refused } from "../platform/refused.ts";
import { open, randomToken, seal } from "../platform/secrets.ts";
import type { SettingsRepository } from "../settings/repository.ts";

// OpenAI's "Sign in with ChatGPT" for open-source apps: https://developers.openai.com/siwc/token-sharing-open-source
const RESOURCE = "https://api.openai.com/v1";
const PLAN = "chatgpt.tokens.use.direct";
const SCOPE = `openid profile email offline_access resource.invoke ${PLAN}`;
/** Nothing listens there. The user pastes the address of the page that doesn't load. */
const REDIRECT = "http://127.0.0.1:1455/auth/callback";
/** A review has to end with the token it started with, and they last an hour. */
const ENOUGH_MS = 30 * 60_000;
/** What OpenAI says about a sign-in that is over. Anything else may work the next time. */
const OVER = new Set(["invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused"]);

interface Tokens { access: string; refresh: string; expiresAt: number }
/** Torii as an app in the user's ChatGPT. It stays after signing out, so the next sign-in is the same app, with the same limit. */
interface Registration { hostId: string; clientId: string; subject: string; email: string | null; model: string | null; tokens: Tokens | null }
interface Attempt { state: string; nonce: string; verifier: string; hostId: string; known: Registration | null; until: number }

class Rejected extends Error {}

/** The ChatGPT plan of one user, used by Torii as an app of its own. */
export class ChatGPT {
  #config: Config;
  #settings: SettingsRepository;
  #attempt: Attempt | null = null;
  #renewing: Promise<Registration | null> | null = null;
  constructor(config: Config, settings: SettingsRepository) { this.#config = config; this.#settings = settings; }

  async #registration(): Promise<Registration | null> {
    const sealed = await this.#settings.get("chatgpt");
    return sealed ? JSON.parse(open(this.#config.secretKey, sealed)) as Registration : null;
  }
  #save(r: Registration) { return this.#settings.set("chatgpt", seal(this.#config.secretKey, JSON.stringify(r))); }

  /** Whose plan it is, or null if there is none. */
  async account(): Promise<{ email: string | null } | null> {
    const r = await this.#registration();
    return r?.tokens ? { email: r.email } : null;
  }

  async start(): Promise<{ url: string }> {
    const known = await this.#registration();
    const attempt = this.#attempt = {
      state: randomToken(), nonce: randomToken(), verifier: randomToken(), hostId: known?.hostId ?? `urn:uuid:${randomUUID()}`, known: known?.clientId ? known : null, until: Date.now() + 15 * 60_000,
    };
    const url = new URL(`${this.#config.openaiAuthUrl}/api/accounts/authorize`);
    url.search = new URLSearchParams({
      response_type: "code", client_id: attempt.known?.clientId ?? "dynamic_agent_client", ...(attempt.known ? {} : { agent_name_hint: "Torii - Sugomi" }),
      ext_agent_host_id: attempt.hostId, redirect_uri: REDIRECT, scope: SCOPE, resource: RESOURCE, state: attempt.state, nonce: attempt.nonce,
      code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"), code_challenge_method: "S256",
      ...(attempt.known?.email ? { login_hint: attempt.known.email } : {}),
    }).toString();
    return { url: url.href };
  }

  /** `address` is where the browser ended. */
  async finish(address: string) {
    const attempt = this.#attempt;
    const url = new URL(address);
    if (url.pathname !== "/auth/callback") throw new Refused("That is not the address of the last page.");
    if (!attempt || attempt.until < Date.now() || url.searchParams.get("state") !== attempt.state) throw new Refused("This sign-in expired. Start again.");
    // The code works once, so the attempt does too.
    this.#attempt = null;
    if (url.searchParams.has("error")) throw new Refused("ChatGPT did not finish the sign-in. Start again.");
    const code = url.searchParams.get("code");
    const issued = url.searchParams.get("client_id");
    const clientId = attempt.known?.clientId ?? issued;
    if (!code || !clientId || (issued && issued !== clientId)) throw new Refused("ChatGPT did not finish the sign-in. Start again.");

    const answer = await this.#token({ grant_type: "authorization_code", client_id: clientId, code, code_verifier: attempt.verifier, redirect_uri: REDIRECT })
      .catch((e: Error) => { throw new Refused(`ChatGPT refused it: ${e.message}`); });
    const who = await this.#identity(answer.id_token, clientId, attempt.nonce);
    if (attempt.known && attempt.known.subject !== who.sub) {
      // A registration belongs to who made it. Another account needs its own.
      await this.#settings.remove("chatgpt");
      throw new Refused("That is another ChatGPT account. Start again to connect it.");
    }
    if (!answer.scope?.split(" ").includes(PLAN)) throw new Refused("ChatGPT did not let Torii use the plan. Start again and allow it.");
    const tokens = tokensOf(answer, null);
    const model = await this.#model(tokens.access);
    if (!model) throw new Refused("This ChatGPT plan has no model for Torii to use.");
    await this.#save({ hostId: attempt.hostId, clientId, subject: who.sub, email: who.email ?? null, model, tokens });
  }

  /** What a review needs. Null if there is no plan to use. */
  async credential(): Promise<{ token: string; model: string | null } | null> {
    let r = await this.#registration();
    if (r?.tokens && r.tokens.expiresAt - Date.now() < ENOUGH_MS) {
      // Renewing gives another refresh token and kills this one, so only one at a time.
      this.#renewing ??= this.#renew().finally(() => { this.#renewing = null; });
      r = await this.#renewing;
    }
    return r?.tokens ? { token: r.tokens.access, model: r.model } : null;
  }

  async #renew(): Promise<Registration | null> {
    const r = await this.#registration();
    if (!r?.tokens) return r;
    try {
      r.tokens = tokensOf(await this.#token({ grant_type: "refresh_token", client_id: r.clientId, refresh_token: r.tokens.refresh }), r.tokens);
    } catch (e) {
      if (e instanceof Rejected && OVER.has(e.message)) r.tokens = null;
      else if (r.tokens.expiresAt > Date.now()) return r;
      else throw new Error(`Could not renew the ChatGPT sign-in: ${(e as Error).message}`);
    }
    // Someone may have signed out meanwhile.
    if (!(await this.account())) return null;
    await this.#save(r);
    if (r.tokens) {
      // The plan may have changed, and its models with it.
      const model = await this.#model(r.tokens.access);
      if (model && model !== r.model) { r.model = model; await this.#save(r); }
    }
    return r;
  }

  async signOut() {
    this.#attempt = null;
    await this.#renewing?.catch(() => undefined);
    const r = await this.#registration();
    if (!r?.tokens) return;
    await this.#save({ ...r, tokens: null });
    // Best effort: the user can also disconnect Torii in ChatGPT.
    await this.#post("/api/accounts/oauth/revoke", { token: r.tokens.refresh, token_type_hint: "refresh_token", client_id: r.clientId }).catch(() => undefined);
  }

  #post(path: string, body: Record<string, string>) {
    return fetch(this.#config.openaiAuthUrl + path, { method: "POST", body: new URLSearchParams(body), signal: AbortSignal.timeout(20_000) });
  }

  async #token(body: Record<string, string>): Promise<Answer> {
    const response = await this.#post("/api/accounts/oauth/token", { ...body, resource: RESOURCE });
    const answer = await response.json().catch(() => null) as (Answer & { error?: string | { code?: string } }) | null;
    if (!response.ok || !answer?.access_token) {
      const error = typeof answer?.error === "string" ? answer.error : answer?.error?.code;
      throw new Rejected(error ?? String(response.status));
    }
    return answer;
  }

  /** Checks that the ID token is OpenAI's, for this app and this sign-in. */
  async #identity(token: string | undefined, clientId: string, nonce: string): Promise<{ sub: string; email?: string }> {
    const failed = new Refused("ChatGPT did not finish the sign-in. Start again.");
    const [head, body, signature] = (token ?? "").split(".");
    if (!head || !body || !signature) throw failed;
    const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());
    const { alg, kid } = read(head);
    const { keys } = await (await fetch(`${this.#config.openaiAuthUrl}/.well-known/jwks.json`, { signal: AbortSignal.timeout(15_000) })).json() as { keys: { kid: string; kty: string; n: string; e: string }[] };
    const key = keys.find((k) => k.kid === kid);
    if (alg !== "RS256" || !key || !verify("RSA-SHA256", Buffer.from(`${head}.${body}`), createPublicKey({ key, format: "jwk" }), Buffer.from(signature, "base64url"))) throw failed;
    const claims = read(body);
    if (claims.iss !== this.#config.openaiAuthUrl || ![claims.aud].flat().includes(clientId) || claims.nonce !== nonce || claims.exp * 1000 < Date.now() || !claims.sub) throw failed;
    return claims;
  }

  /** The first one OpenAI lists for this account, which is the one it recommends. */
  async #model(token: string): Promise<string | null> {
    const response = await fetch(`${this.#config.openaiUrl}/v1/models`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!response?.ok) return null;
    const { models } = await response.json() as { models?: { slug: string; visibility?: string }[] };
    return models?.find((m) => m.visibility === "list")?.slug ?? null;
  }
}

interface Answer { access_token: string; refresh_token?: string; id_token?: string; expires_in?: number; scope?: string }
const tokensOf = (a: Answer, old: Tokens | null): Tokens =>
  ({ access: a.access_token, refresh: a.refresh_token ?? old?.refresh ?? "", expiresAt: Date.now() + (a.expires_in ?? 3600) * 1000 });
