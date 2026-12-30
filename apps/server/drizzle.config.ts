import { defineConfig } from "drizzle-kit";

/** `pnpm db:generate` compares the schemas of the domains with the last migration, and writes the next one. */
export default defineConfig({ dialect: "sqlite", schema: "./src/*/schema.ts", out: "./migrations" });
