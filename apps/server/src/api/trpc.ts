import { TRPCError, initTRPC } from "@trpc/server";
import { ENGINES } from "@torii/shared";
import { z } from "zod";
import { GitHubError } from "../github/client.ts";
import { Refused } from "../platform/refused.ts";
import type { Person } from "../users/person.ts";

/** Who is asking, with the hash of their session. Everything a user reads or changes goes through `me`. */
export interface Context { session: { hash: string; me: Person } | null }

export const t = initTRPC.context<Context>().create({ sse: { ping: { enabled: true, intervalMs: 15_000 } } });

export const authed = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED", message: "Sign in first." });
  const result = await next({ ctx: { session: ctx.session, me: ctx.session.me } });
  if (result.ok) return result;
  const { cause } = result.error;
  if (cause instanceof Refused) throw new TRPCError({ code: "CONFLICT", message: cause.message });
  if (cause instanceof GitHubError) throw new TRPCError({ code: "BAD_GATEWAY", message: cause.message });
  if (result.error.code !== "INTERNAL_SERVER_ERROR") return result;
  console.error(cause ?? result.error);
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Something went wrong. See the server's log." });
});

export const ownerOnly = authed.use(({ ctx, next }) => {
  if (!ctx.me.user.isOwner) throw new TRPCError({ code: "FORBIDDEN", message: "Only the owner of this Torii can do this." });
  return next();
});

export const engine = z.enum(ENGINES);
