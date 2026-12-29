import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./platform/config.ts";

const config = loadConfig();
const { app, people, close } = await createApp(config);
const server = serve({ fetch: app.fetch, port: config.port }, () => console.log(`Torii on ${config.publicUrl} (port ${config.port})`));
const poll = () => void people.poll().catch((e) => console.error("Could not look for reviews:", e));
poll();
const timer = setInterval(poll, config.pollSeconds * 1000);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    clearInterval(timer);
    people.stop();
    server.close();
    // Let aborted work settle, then leave even if a browser still holds its event stream.
    setTimeout(() => void close().finally(() => process.exit(0)), 500);
  });
}
