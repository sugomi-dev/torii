import type { Engine, LogLine, Usage } from "@torii/shared";

type Log = (kind: LogLine["kind"], text: string) => void;

export interface Command {
  bin: string;
  args: string[];
  /** How the CLI wants the prompt, when it is not as it is. */
  input?: (prompt: string) => string;
  /** Reads one line of the CLI's output. Returns the result when it arrives. */
  parse: (event: any, log: Log) => { output: unknown; usage: Usage } | { error: string; limited?: boolean } | null;
}

export const RELAY_PASSWORD = "TORII_RELAY_PASSWORD";

/**
 * Read, search, nothing else. `--restricted` keeps the file tools inside the working directory and
 * `--safe-mode` ignores any CLAUDE.md, hook or plugin the pull request brings along.
 */
function claude(schema: unknown, _schemaPath: string, model?: string): Command {
  return {
    bin: "claude",
    args: ["-p", "--output-format", "stream-json", "--verbose", "--safe-mode", "--restricted", "--strict-mcp-config",
      "--tools", "Read,Grep,Glob", "--permission-mode", "dontAsk", "--no-session-persistence",
      "--json-schema", JSON.stringify(schema), ...(model ? ["--model", model] : [])],
    parse(event, log) {
      if (event.type === "assistant") {
        for (const part of event.message?.content ?? []) {
          if (part.type === "text" && part.text.trim()) log("text", part.text);
          if (part.type === "tool_use" && part.name !== "StructuredOutput") {
            const i = part.input ?? {};
            log("tool", `${part.name} ${[i.pattern, i.file_path ?? i.path].filter(Boolean).join(" in ")}`);
          }
        }
      } else if (event.type === "system" && event.subtype === "permission_denied") log("warn", `Denied: ${event.message}`);
      else if (event.type === "result") {
        if (event.is_error || event.structured_output === undefined) {
          const error: string = event.result || event.errors?.join("; ") || `Claude Code stopped: ${event.subtype}`;
          // Without is_error this may be the model's own text, and the code it reads can talk about limits too.
          return { error, limited: !!event.is_error && OUT_OF_USAGE.test(error) };
        }
        const u = event.usage ?? {};
        return {
          output: event.structured_output,
          usage: {
            inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
            outputTokens: u.output_tokens ?? 0, costUsd: event.total_cost_usd ?? null,
          },
        };
      }
      return null;
    },
  };
}

/**
 * Codex reads through shell commands, and its stock read-only sandbox lets them read the whole
 * disk, its own credentials included. This profile leaves only the workspace and system basics.
 */
function codex(_schema: unknown, schemaPath: string, model?: string, relayUrl?: string): Command {
  let last = "";
  return {
    bin: "codex",
    args: ["exec", "--json", "--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
      "-c", 'default_permissions="torii"',
      "-c", 'permissions.torii.filesystem={":minimal"="read",":project_roots"={"."="read"}}',
      "-c", 'approval_policy="never"', "-c", "project_doc_max_bytes=0",
      // With a ChatGPT plan, where the key is a password for the relay.
      ...(relayUrl ? ["-c", 'model_provider="chatgpt_plan"', "-c", `model_providers.chatgpt_plan={name="ChatGPT plan",base_url="${relayUrl}/v1",env_key="${RELAY_PASSWORD}",wire_api="responses",requires_openai_auth=false,supports_websockets=false}`] : []),
      "--output-schema", schemaPath, ...(model ? ["-m", model] : []), "-"],
    parse(event, log) {
      const item = event.item;
      if (event.type === "item.completed" && item?.type === "agent_message") {
        last = item.text;
        if (item.phase === "commentary") log("text", item.text);
      } else if (event.type === "item.completed" && item?.type === "command_execution") log("tool", item.command);
      else if (event.type === "turn.failed" || event.type === "error") {
        const message = event.error?.message ?? event.message ?? "Codex failed.";
        if (event.type === "turn.failed") return { error: message, limited: OUT_OF_USAGE.test(message) };
        log("warn", message);
      } else if (event.type === "turn.completed") {
        try {
          return { output: JSON.parse(last), usage: { inputTokens: event.usage?.input_tokens ?? 0, outputTokens: event.usage?.output_tokens ?? 0, costUsd: null } };
        } catch { return { error: "Codex did not answer in the expected format." }; }
      }
      return null;
    },
  };
}

/**
 * Google's Antigravity CLI. It searches through shell commands, in its own sandbox: no network, nothing can be written, and only
 * the workspace is there. Its file tool is another matter: it stops the job when it is asked for something outside, and
 * the rules below say no before that. `/proc` can't be one of them, because the sandbox needs it.
 */
function gemini(schema: unknown, _schemaPath: string, model?: string): Command {
  const settings = {
    modelProvider: "gemini", agentMode: "", toolPermission: "proceed-in-sandbox", enableTerminalSandbox: true,
    permissions: { deny: ["write_file(*)", "read_url(*)", "execute_url(*)", "download_url(*)", "mcp(*)", ...["/accounts", "/app", "/run", "/root", "/home"].map((dir) => `read_file(${dir})`)] },
  };
  return {
    bin: "agy",
    args: ["--no-server", "--input-format", "stream-json", "--output-format", "stream-json", "--disable-slash-commands",
      "--settings", JSON.stringify(settings), "--json-schema", JSON.stringify(schema), ...(model ? ["--model", model] : [])],
    input: (prompt) => `${JSON.stringify({ event: "user", message: { content: prompt } })}\n`,
    parse(event, log) {
      const step = event.step_update;
      if (event.event === "step_update" && step?.step_type === "tool" && step.tool_name !== "finish") {
        const { parameters: p = {}, error } = step.tool_info ?? {};
        if (step.state === "DONE") log("tool", p.CommandLine ?? [step.tool_name, p.Path].filter(Boolean).join(" "));
        else if (step.state === "ERROR") log("warn", `${step.tool_name}: ${error?.message ?? "failed"}`);
      } else if (event.event === "result") {
        const r = event.result ?? {};
        if (r.status !== "SUCCESS") {
          const message: string = r.error || `Gemini stopped: ${r.status}`;
          return { error: message, limited: OUT_OF_USAGE.test(message) };
        }
        // It also says SUCCESS when it gave up on the format, or when it was stopped for reading outside the workspace.
        if (r.structured_output == null) return { error: "Gemini did not answer in the expected format." };
        const u = r.usage ?? {};
        return { output: r.structured_output, usage: { inputTokens: u.input_tokens ?? 0, outputTokens: (u.output_tokens ?? 0) + (u.thinking_tokens ?? 0), costUsd: null } };
      }
      return null;
    },
  };
}

/** What the CLIs say when the account ran out: a plan's limit, or an API key without credits. */
const OUT_OF_USAGE = /usage limit|(hit|reached) your .{0,30}limit|credit balance is too low|exceeded your current quota/i;

export const COMMANDS: Record<Engine, typeof codex> = { claude, codex, gemini };
/** Gemini is not here: it only works with a key. */
export const STATUS: Record<Exclude<Engine, "gemini">, string[]> = { claude: ["auth", "status"], codex: ["login", "status"] };
