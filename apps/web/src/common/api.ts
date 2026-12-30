import type { AppRouter } from "@torii/server/router";
import type { LogLine } from "@torii/shared";
import { QueryClient, useQuery } from "@tanstack/react-query";
import { TRPCClientError, createTRPCClient, httpBatchLink, httpSubscriptionLink, splitLink } from "@trpc/client";
import type { inferRouterOutputs } from "@trpc/server";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import i18next from "i18next";
import { useEffect } from "react";
import { notify } from "./notices.ts";

type Outputs = inferRouterOutputs<AppRouter>;
export type AppState = Outputs["state"];
export type RunDetail = Outputs["run"]["get"];

export const isSignedOut = (e: unknown) => e instanceof TRPCClientError && e.data?.code === "UNAUTHORIZED";

export const queryClient = new QueryClient({
  // The server says when something changed, so nothing goes stale by itself.
  defaultOptions: { queries: {
    staleTime: Infinity, retry: (count, e) => !isSignedOut(e) && count < 2,
  } },
});
export const client = createTRPCClient<AppRouter>({
  links: [splitLink({ condition: (op) => op.type === "subscription", true: httpSubscriptionLink({ url: "/trpc" }), false: httpBatchLink({ url: "/trpc" }) })],
});
export const trpc = createTRPCOptionsProxy<AppRouter>({ client, queryClient });

const addLine = (lines: LogLine[], line: LogLine) => (lines.some((l) => l.id === line.id) ? lines : [...lines, line].slice(-1000));

/** Keeps everything on screen in step with the server while the panel is open. */
export function useServerEvents(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const subscription = client.events.subscribe(undefined, {
      // Also runs after a reconnection, when changes may have been missed.
      onStarted: () => void queryClient.invalidateQueries(),
      onData: (event) => {
        if (event.type === "notice") {
          const { kind, id, repo, number, title, points } = event.notice;
          notify(kind === "failed" ? i18next.t("notice.failed") : i18next.t("notice.waiting", { count: points }), `${repo}#${number}\n${title}`, id);
          return;
        }
        if (event.type === "log") {
          queryClient.setQueryData(trpc.run.logs.queryKey({ id: event.line.runId, node: event.line.nodeId }), (old) => old && addLine(old, event.line));
          return;
        }
        void queryClient.invalidateQueries(trpc.state.queryFilter());
        if (!event.runId) void queryClient.invalidateQueries(trpc.knowledge.pathFilter());
        if (event.runId) void queryClient.invalidateQueries(trpc.run.get.queryFilter({ id: event.runId }));
      },
    });
    return () => subscription.unsubscribe();
  }, [active]);
}

export const refreshState = () => queryClient.invalidateQueries(trpc.state.queryFilter());
export const useAppState = () => useQuery(trpc.state.queryOptions());
export const useRepositories = () => useQuery(trpc.knowledge.repos.queryOptions()).data;
export const useKnowledge = (repo: string) => useQuery(trpc.knowledge.about.queryOptions({ repo })).data;
export const useTalk = (id: number) => useQuery(trpc.knowledge.talk.queryOptions({ id })).data;
export const useRun = (id: string) => useQuery(trpc.run.get.queryOptions({ id }));
/** The lines around a finding. They never change in a review. */
export const useCode = (at: { id: string; path: string; line: number; around: number }, open: boolean) => useQuery(trpc.run.code.queryOptions(at, { enabled: open, placeholderData: (before) => before })).data;
/** Whether the author did something after this round started. Asks GitHub, so only while it matters. */
export const useStale = (id: string, waiting: boolean) => useQuery(trpc.run.stale.queryOptions({ id }, { enabled: waiting, staleTime: 30_000, refetchInterval: 60_000 })).data === true && waiting;
export const useLogs = (id: string, node: string) => useQuery(trpc.run.logs.queryOptions({ id, node }, { staleTime: 0 })).data ?? [];
