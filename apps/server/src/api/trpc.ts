import { TRPCError, initTRPC } from "@trpc/server";
import { ENGINES } from "@torii/shared";
import { z } from "zod";
import { GitHubError } from "../github/client.ts";
import { Refused } from "../platform/refused.ts";
import type { Torii } from "../torii.ts";

/** Null when who asks did not come from a link of this Torii. */
export interface Context { me: Torii | null }

export const t = initTRPC.context<Context>().create({ sse: { ping: { enabled: true, intervalMs: 15_000 } } });

export const authed = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.me) throw new TRPCError({ code: "UNAUTHORIZED", message: "Open Torii from the terminal first." });
  const result = await next({ ctx: { me: ctx.me } });
  if (result.ok) return result;
  const { cause } = result.error;
  if (cause instanceof Refused) throw new TRPCError({ code: "CONFLICT", message: cause.message });
  if (cause instanceof GitHubError) throw new TRPCError({ code: "BAD_GATEWAY", message: cause.message });
  if (result.error.code !== "INTERNAL_SERVER_ERROR") return result;
  console.error(cause ?? result.error);
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Something went wrong. See the terminal where Torii is running." });
});

export const engine = z.enum(ENGINES);
