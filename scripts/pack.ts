// Makes the npm package in dist/: the server in one file, the panel, the migrations, and only what they need from npm.
import { chmodSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite";

const root = join(import.meta.dirname, "..");
const out = join(root, "dist");
const read = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8"));
const main = read("package.json");
const { dependencies } = read("apps/server/package.json");
const fromNpm = Object.fromEntries(Object.entries(dependencies as Record<string, string>).filter(([name]) => !name.startsWith("@torii/")));

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "app"), { recursive: true });
await build({ root: join(root, "apps/web"), configFile: join(root, "apps/web/vite.config.ts"), build: { outDir: join(out, "app/panel") } });
await build({
  root: join(root, "apps/server"), configFile: false,
  // Only the code of this repository goes in the file. The rest is installed by npm.
  ssr: { noExternal: [/^@torii\//], external: Object.keys(fromNpm) },
  build: { ssr: "src/main.ts", target: "node24", outDir: join(out, "app"), emptyOutDir: false, minify: false, rollupOptions: { output: { entryFileNames: "torii.js", banner: "#!/usr/bin/env node" } } },
});
chmodSync(join(out, "app/torii.js"), 0o755);
cpSync(join(root, "apps/server/migrations"), join(out, "app/migrations"), { recursive: true });
for (const file of ["README.md", "LICENSE", "CHANGELOG.md"]) cpSync(join(root, file), join(out, file));
writeFileSync(join(out, "package.json"), `${JSON.stringify({
  name: "@sugomi-dev/torii", version: main.version, description: main.description, license: main.license, type: "module",
  homepage: "https://torii.sugomi.dev", repository: { type: "git", url: "git+https://github.com/sugomi-dev/torii.git" }, bugs: "https://github.com/sugomi-dev/torii/issues",
  keywords: ["code-review", "pull-requests", "github", "claude-code", "codex"],
  bin: { torii: "app/torii.js" }, files: ["app", "CHANGELOG.md"], os: ["linux", "darwin"], engines: main.engines, dependencies: fromNpm, publishConfig: { access: "public" },
}, null, 2)}\n`);
console.log(`\nReady in dist/. To try it: npm install -g ./dist`);
