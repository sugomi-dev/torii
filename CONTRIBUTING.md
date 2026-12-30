# Contributing

Bugs and ideas are welcome as issues. For anything bigger than a fix, open one before the code, so nobody works for nothing.

1. Start it with the steps in [Development](#development).
2. Before the pull request, run `pnpm check`, `pnpm test` and `pnpm build`. CI runs the same.
3. Read the [architecture](docs/architecture.md) and its decisions. `pnpm check` refuses what breaks them.
4. Something the user can notice needs a test, and its texts in every language of `apps/web/public/locales`.

Titles of commits and pull requests follow [Conventional Commits](https://www.conventionalcommits.org), such as `fix: keep the undone findings`.

If whoever uses Torii will notice the change, add a line to an **Unreleased** section at the top of the [changelog](CHANGELOG.md).

Security problems go through [another way](SECURITY.md). What you send is under the [MIT license](LICENSE).

## Development

```sh
mise install && pnpm install
pnpm dev     # reloads as you edit; keeps its data in ./data
pnpm test    # Vitest: real server, database and git; fake GitHub, gh and AIs
pnpm check   # types, then the rules of sugomi.json
pnpm build   # the npm package, in dist/
```

`pnpm dev` prints a link that opens the panel. It uses your real `gh`, `claude` and `codex`, so what you publish there is published. It uses the same port as an
installed Torii: stop that one first, or set `TORII_PORT`.

`pnpm check` also runs [sugomi](https://github.com/sugomi-dev/sugomi-js), set up in `sugomi.json`: unused code and
dependencies, licenses, and the rules of the [architecture](docs/architecture.md).
In Claude Code, the same rules refuse a write that breaks them.

**Releasing.** Change the version in `package.json` and the changelog, run `pnpm build`, try it with `npm install -g ./dist`, and then `npm publish ./dist`.

**Translating the panel.** The texts are in `apps/web/public/locales`, served as static files: one file for the panel, and one for what
the server says. Copy the ones of an existing language, translate, and list them in `apps/web/src/i18n.ts`.
The tests tell you if a text is missing.

| | |
|---|---|
| `apps/web` | The panel: Vite, React, React Flow |
| `apps/server` | The `torii` command: the API of the panel, GitHub, the programs it starts, and the executor that walks the graph. Node, Hono, tRPC, PGlite |
| `packages/shared` | Types used by both |
| `scripts` | What builds the npm package |
