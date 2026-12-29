import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";

const config = loadConfig();
const { app, store, executor, poller } = await createApp(config);
const server = serve({ fetch: app.fetch, port: config.port }, () => console.log(`Torii on ${config.publicUrl} (port ${config.port})`));
void poller.poll();
const timer = setInterval(() => void poller.poll(), config.pollSeconds * 1000);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    clearInterval(timer);
    executor.stop();
    server.close();
    // Let aborted work settle, then leave even if a browser still holds its event stream.
    setTimeout(() => void store.close().finally(() => process.exit(0)), 500);
  });
}
