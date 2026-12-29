import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import { sameSecret } from "@torii/shared/same-secret";

const GEMINI = process.env.GEMINI_API_URL ?? "https://generativelanguage.googleapis.com";
/** The CLI tries again by itself. After this many in a row it is not a hiccup. */
const TRIES = 4;
/** Tools of the API that reach the web. What is under review could talk the AI into sending code there. */
const WEB = ["googleSearch", "google_search", "googleSearchRetrieval", "google_search_retrieval", "urlContext", "url_context"];

/**
 * Stands between the Gemini CLI and Google during one job. The commands the AI runs can read the CLI's environment,
 * so what is there is a password for this relay, worth nothing after the job, and the key stays here.
 */
export async function relay(key: string, failed: (message: string, limited: boolean) => void) {
  const password = randomUUID();
  let failures = 0;
  const server = createServer(async (req, res) => {
    const refuse = (code: number, message: string) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify({ error: { code, message, status: "PERMISSION_DENIED" } }));
    try {
      if (!sameSecret(String(req.headers["x-goog-api-key"] ?? ""), password)) return void refuse(403, "Not for you.");
      if (req.method !== "POST" || !/^\/v1beta\/models\/[\w.-]+:(streamGenerateContent|generateContent|countTokens)(\?alt=sse)?$/.test(req.url ?? "")) return void refuse(403, "Not available in a review.");
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const { tools } = JSON.parse(body.toString()) as { tools?: object[] };
      if (tools?.some((tool) => WEB.some((name) => name in tool))) return void refuse(403, "There is no web search in a review.");

      const gone = new AbortController();
      res.on("close", () => gone.abort());
      const answer = await fetch(GEMINI + req.url, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body, signal: gone.signal });
      const type = { "content-type": answer.headers.get("content-type") ?? "application/json" };
      if (!answer.ok) {
        const text = await answer.text();
        const limited = answer.status === 429;
        // A limit per minute goes away while the CLI waits. The one of the day doesn't.
        if (++failures >= TRIES || (limited && /PerDay/.test(text))) failed(messageOf(text) ?? `Gemini answered ${answer.status}.`, limited);
        res.writeHead(answer.status, type).end(text);
        return;
      }
      failures = 0;
      res.writeHead(200, type);
      Readable.fromWeb(answer.body as any).on("error", () => res.destroy()).pipe(res);
    } catch {
      if (res.headersSent) res.destroy();
      else refuse(502, "Could not reach Gemini.");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    env: { GEMINI_API_KEY: password, GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` },
    close() { server.close(); server.closeAllConnections(); },
  };
}

function messageOf(text: string): string | null {
  try {
    const parsed = JSON.parse(text);
    return (Array.isArray(parsed) ? parsed[0] : parsed).error.message ?? null;
  } catch { return null; }
}
