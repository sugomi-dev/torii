import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable, Transform } from "node:stream";
import { sameSecret } from "@torii/shared/same-secret";

/** What a relay needs to know about who is on the other side. */
interface Provider {
  name: string;
  url: string;
  /** What the CLI may ask, as "METHOD path". */
  allowed: RegExp;
  /** The password the CLI sent, where it puts the key. */
  password: (headers: IncomingHttpHeaders) => string;
  headers: (key: string, sent: IncomingHttpHeaders) => Record<string, string>;
  /** Why this request may not go, if so. */
  refuses?: (body: any) => string | null;
  /** An error that trying again doesn't solve. Null if it may. */
  final: (error: { code?: unknown; message?: string }, text: string, status: number) => Failure | null;
}
interface Failure { message: string; limited: boolean }
type Failed = (failure: Failure) => void;

/** Tools of the Gemini API that reach the web. What is under review could talk the AI into sending code there. */
const WEB = ["googleSearch", "google_search", "googleSearchRetrieval", "google_search_retrieval", "urlContext", "url_context"];
/** Between the CLI and the relay, not for who is on the other side. */
const HOP = ["host", "connection", "content-length", "transfer-encoding", "accept-encoding", "authorization"];

export const GEMINI: Provider = {
  name: "Gemini",
  url: process.env.GEMINI_API_URL ?? "https://generativelanguage.googleapis.com",
  allowed: /^POST \/v1beta\/models\/[\w.-]+:(streamGenerateContent|generateContent|countTokens)(\?alt=sse)?$/,
  password: (headers) => String(headers["x-goog-api-key"] ?? ""),
  headers: (key) => ({ "content-type": "application/json", "x-goog-api-key": key }),
  refuses: ({ tools }) => (tools?.some((tool: object) => WEB.some((name) => name in tool)) ? "There is no web search in a review." : null),
  // A limit per minute goes away while the CLI waits. The one of the day doesn't.
  final: (error, text, status) => (status === 429 && /PerDay/.test(text) ? { message: error.message ?? "Gemini has no usage left.", limited: true } : null),
};

/** Codex with the ChatGPT plan of the owner, where Torii is an app with a limit of its own. */
export const CHATGPT: Provider = {
  name: "ChatGPT",
  url: process.env.OPENAI_API_URL ?? "https://api.openai.com",
  allowed: /^POST \/v1\/responses$/,
  password: (headers) => (headers.authorization ?? "").replace(/^Bearer /, ""),
  headers: (key, sent) => ({
    ...Object.fromEntries(Object.entries(sent).filter(([name, value]) => typeof value === "string" && !HOP.includes(name))) as Record<string, string>,
    authorization: `Bearer ${key}`, originator: "torii",
  }),
  final: ({ code }) => (code === "subscription_sharing_usage_limit_exceeded" ? { message: "Torii has no usage left in your ChatGPT plan. See your limits in ChatGPT, in Settings → Usage.", limited: true }
    : code === "subscription_sharing_user_not_eligible" ? { message: "Your ChatGPT plan can't be used in other apps.", limited: false } : null),
};

/** The CLI tries again by itself. After this many in a row it is not a hiccup. */
const TRIES = 4;

/**
 * Stands between a CLI and its AI during one job. The commands the AI runs can read the CLI's environment,
 * so what is there is a password for this relay, worth nothing after the job, and the key stays here.
 */
export async function relay(provider: Provider, key: string, failed: Failed) {
  const password = randomUUID();
  let failures = 0;
  const server = createServer(async (req, res) => {
    const refuse = (code: number, message: string) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify({ error: { code, message, status: "PERMISSION_DENIED" } }));
    try {
      if (!sameSecret(provider.password(req.headers), password)) return void refuse(403, "Not for you.");
      if (!provider.allowed.test(`${req.method} ${req.url}`)) return void refuse(403, "Not available in a review.");
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const refused = provider.refuses?.(JSON.parse(body.toString()));
      if (refused) return void refuse(403, refused);

      const gone = new AbortController();
      res.on("close", () => gone.abort());
      const answer = await fetch(provider.url + req.url, { method: "POST", headers: provider.headers(key, req.headers), body, signal: gone.signal });
      const type = { "content-type": answer.headers.get("content-type") ?? "application/json" };
      if (!answer.ok) {
        const text = await answer.text();
        const error = errorOf(text);
        const final = provider.final(error, text, answer.status);
        if (final) failed(final);
        else if (++failures >= TRIES) failed({ message: error.message ?? `${provider.name} answered ${answer.status}.`, limited: answer.status === 429 });
        res.writeHead(answer.status, type).end(text);
        return;
      }
      failures = 0;
      res.writeHead(200, type);
      Readable.fromWeb(answer.body as any).on("error", () => res.destroy()).pipe(watch(provider, failed)).pipe(res);
    } catch {
      if (res.headersSent) res.destroy();
      else refuse(502, `Could not reach ${provider.name}.`);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    password, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close() { server.close(); server.closeAllConnections(); },
  };
}

/** Lets everything through, and looks for the event that says it failed after it had started. */
function watch(provider: Provider, failed: Failed) {
  const decoder = new TextDecoder();
  let pending = "";
  return new Transform({
    transform(chunk, _encoding, done) {
      const lines = (pending + decoder.decode(chunk, { stream: true })).split("\n");
      pending = lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("data:") || !line.includes('"response.failed"')) continue;
        try {
          const event = JSON.parse(line.slice(5));
          const final = event.type === "response.failed" ? provider.final(event.response.error ?? {}, line, 200) : null;
          if (final) failed(final);
        } catch { /* the CLI reads it too, and says what it understood */ }
      }
      done(null, chunk);
    },
  });
}

function errorOf(text: string): { code?: unknown; message?: string } {
  try {
    const parsed = JSON.parse(text);
    return (Array.isArray(parsed) ? parsed[0] : parsed).error ?? { message: parsed.detail };
  } catch { return {}; }
}
