import type { AppRouter } from "@torii/server/router";
import type { LogLine } from "@torii/shared";
import { QueryClient, useQuery } from "@tanstack/react-query";
import { TRPCClientError, createTRPCClient, httpBatchLink, httpSubscriptionLink, splitLink } from "@trpc/client";
import type { inferRouterOutputs } from "@trpc/server";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { useEffect } from "react";

type Outputs = inferRouterOutputs<AppRouter>;
export type AppState = Outputs["state"];
export type Setup = Outputs["setup"];
export type RunDetail = Outputs["run"]["get"];

export const isSignedOut = (e: unknown) => e instanceof TRPCClientError && e.data?.code === "UNAUTHORIZED";

export const queryClient = new QueryClient({
  // The server says when something changed, so nothing goes stale by itself.
  defaultOptions: { queries: { staleTime: Infinity, retry: (count, e) => !isSignedOut(e) && count < 2 } },
});
export const client = createTRPCClient<AppRouter>({
  links: [splitLink({ condition: (op) => op.type === "subscription", true: httpSubscriptionLink({ url: "/trpc" }), false: httpBatchLink({ url: "/trpc" }) })],
});
export const trpc = createTRPCOptionsProxy<AppRouter>({ client, queryClient });

const addLine = (lines: LogLine[], line: LogLine) => (lines.some((l) => l.id === line.id) ? lines : [...lines, line].slice(-1000));

/** Keeps everything on screen in step with the server while signed in. */
export function useServerEvents(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const subscription = client.events.subscribe(undefined, {
      // Also runs after a reconnection, when changes may have been missed.
      onStarted: () => void queryClient.invalidateQueries(),
      onData: (event) => {
        if (event.type === "log") {
          queryClient.setQueryData(trpc.run.logs.queryKey({ id: event.line.runId, node: event.line.nodeId }), (old) => old && addLine(old, event.line));
          return;
        }
        void queryClient.invalidateQueries(trpc.state.queryFilter());
        if (event.runId) void queryClient.invalidateQueries(trpc.run.get.queryFilter({ id: event.runId }));
      },
    });
    return () => subscription.unsubscribe();
  }, [active]);
}

export const useSetup = () => useQuery(trpc.setup.queryOptions());
export const useAppState = () => useQuery(trpc.state.queryOptions());
export const useRun = (id: string) => useQuery(trpc.run.get.queryOptions({ id }));
/** Whether the author did something after this round started. Asks GitHub, so only while it matters. */
export const useStale = (id: string, waiting: boolean) => useQuery(trpc.run.stale.queryOptions({ id }, { enabled: waiting, staleTime: 30_000, refetchInterval: 60_000 })).data === true && waiting;
export const useLogs = (id: string, node: string) => useQuery(trpc.run.logs.queryOptions({ id, node }, { staleTime: 0 })).data ?? [];
