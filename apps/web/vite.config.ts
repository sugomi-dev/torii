import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** For `pnpm dev`: the panel comes from here, and the rest from Torii, which only answers its own address. */
const target = `http://127.0.0.1:${process.env.TORII_PORT ?? 4117}`;
const torii = { target, changeOrigin: true, headers: { origin: target } };

export default defineConfig({
  plugins: [react()],
  build: { target: "es2024" },
  server: { port: 5174, strictPort: true, proxy: { "/trpc": torii, "/enter": torii } },
});
