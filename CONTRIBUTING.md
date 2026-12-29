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
pnpm dev     # everything in Docker, reloading as you edit: http://localhost:5173
pnpm db      # only Postgres, enough for the tests
pnpm test    # Vitest: real server, runner, Postgres and git; fake GitHub and AIs
pnpm check   # types, then the rules of sugomi.json
```

`pnpm dev` only needs `OWNER_LOGIN` in `.env`. Its data and sign-ins are separate
from the real installation: add `-f infra/docker-compose.dev.yml` to the `docker compose exec claude claude auth login` that signs in to Claude Code. After changing
dependencies, run it again.

`pnpm check` also runs [sugomi](https://github.com/sugomi-dev/sugomi-js), set up in `sugomi.json`: unused code and
dependencies, variables missing from `.env.example`, licenses, and the rules of the
[architecture](docs/architecture.md). A variable that is not for whoever installs Torii goes in `env.ignore`.
In Claude Code, the same rules refuse a write that breaks them.

**Translating the panel.** The texts are in `apps/web/public/locales`, served as static files: one file for the panel, and one for what
the server says. Copy the ones of an existing language, translate, and list them in `apps/web/src/i18n.ts`.
The tests tell you if a text is missing.

| | |
|---|---|
| `apps/web` | The panel: Vite, React, React Flow |
| `apps/server` | tRPC API, GitHub, and the executor that walks the graph: Node, Hono, Postgres |
| `apps/runner` | Runs the Claude Code, Codex and Antigravity (Gemini) CLIs. The only part with access to them |
| `packages/shared` | Types used by all of them |
| `infra` | The Dockerfile, and one compose file for each: production, Coolify and development |
