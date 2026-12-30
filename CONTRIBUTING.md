# Contributing

Bugs and ideas are welcome as issues. For anything bigger than a fix, open one before the code, so nobody works for nothing.

1. Start it with the steps in [Development](#development).
2. Before the pull request, run `pnpm check`, `pnpm test` and `pnpm build`. CI runs the same.
3. Read the [architecture](docs/architecture.md) and its decisions. `pnpm check` refuses what breaks them.
4. Something the user can notice needs a test, and its texts in every language of `apps/web/public/locales`.

Titles of commits and pull requests follow [Conventional Commits](https://www.conventionalcommits.org), such as `fix: keep the undone findings`.

The title of the pull request becomes a line of the [changelog](CHANGELOG.md) when it is a `feat` or a `fix`, so write it for whoever uses Torii. Don't edit that file or the version by hand.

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

**Releasing.** [release-please](https://github.com/googleapis/release-please) keeps a pull request open with the next version and its changelog. Merging it tags
the version and publishes `@sugomi-js/torii` on npm.

**The site.** `apps/site` is [torii.sugomi.dev](https://torii.sugomi.dev): plain HTML, one page for each language, served by Caddy. A push to `main` that changes it deploys it.
To see it as it is served, `docker build -t torii-site -f apps/site/Dockerfile . && docker run --rm -p 4173:80 torii-site`.

**The docs.** `apps/site/docs` is [torii.sugomi.dev/docs](https://torii.sugomi.dev/docs/), made with [VitePress](https://vitepress.dev). Every page exists in English and, with the same
name, in `pt-br`. To write them, `pnpm --filter @torii/site dev`. What a user sees changed? Change the page in the same pull request.

**Translating the panel.** The texts are in `apps/web/public/locales`, served as static files: one file for the panel, and one for what
the server says. Copy the ones of an existing language, translate, and list them in `apps/web/src/i18n.ts`.
The tests tell you if a text is missing.

| | |
|---|---|
| `apps/web` | The panel: Vite, React, React Flow |
| `apps/server` | The `torii` command: the API of the panel, GitHub, the programs it starts, and the executor that walks the graph. Node, Hono, tRPC, SQLite |
| `packages/shared` | Types used by both |
| `scripts` | What builds the npm package |
| `apps/site` | [torii.sugomi.dev](https://torii.sugomi.dev): the page of the product and the docs |
