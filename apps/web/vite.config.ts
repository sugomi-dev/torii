import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const server = process.env.SERVER_URL ?? "http://localhost:3000";

export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/trpc": server, "/auth": server } },
});
