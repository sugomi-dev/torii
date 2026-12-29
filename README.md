# torii

Pull requests that ask for your review get one from Claude Code and Codex first. You watch it run on a
graph, discuss the findings with the AI, and decide what goes to GitHub, under your name.

```
review requested → checkout → bugs (Claude Code)  → merge → your decision → publish
                            → security (Codex)              (and discussion)
```

- **Finds the work by itself.** It asks GitHub every minute for pull requests waiting for your review. No
  webhooks and no admin rights on the repositories.
- **Nothing is posted without you.** Ask the AI to add, remove, translate or reword findings, or to change
  their severity. The list changes as you talk, and every change can be undone. Then publish that final list
  as a comment, a request for changes or an approval.
- **Follows up.** When the author answers or pushes code, the AI checks every open finding against the new
  code: fixed, not a problem, accepted or still open. It drafts the answers and you decide what to close.
- **Autopilot, if you want.** Decide the first review, and Torii takes the next rounds: it answers, closes what
  is solved and approves when nothing is left. A risk the author wants to take is still your call. It approves
  in your name based on what an AI concluded about code and comments other people wrote, so think twice before
  using it where an approval alone is enough to merge.
- **Your accounts, your server.** One installation, one user.

> Early version: the flow is fixed. A flow editor and flows per repository come next.

## Install

You need Docker with Compose, and a domain if it runs on a VPS.

1. `cp .env.example .env` and fill it in.
   - **Database:** Postgres runs next to Torii by default. To use your own, change `DATABASE_URL` and
     take `postgres` out of `COMPOSE_PROFILES`. Torii creates its tables by itself, in an empty database.
   - **HTTPS:** add `https` to `COMPOSE_PROFILES`, and Caddy gets the certificate for your domain.
2. Start it with `docker compose up -d` and open the address in `PUBLIC_URL`.
3. Click **Sign in with GitHub** and type the code on GitHub. This uses the app
   [Torii by Sugomi](https://github.com/apps/torii-by-sugomi).
4. In **Settings**, install it on the repositories you choose.
5. Connect the reviewers in **Settings**. One is enough; a reviewer that fails doesn't stop the other.
   In **Flow** you choose the steps, what each one looks for and who does it; if that one is not connected or has no usage left, the other does it.
   - **Codex:** click **Sign in with ChatGPT**. On a VPS, the last page won't load, because it
     points to your own computer: paste its address in the settings to finish.
   - **Claude Code:** paste an API key, or sign in to it on the server with
     `docker compose exec claude claude auth login`.

Requests that were already waiting are listed with a **Review** button; from then on, new ones start on
their own.

**Coolify.** Create a Postgres, then an application from the repository with the Docker Compose build pack, the
base directory `/infra` and the file `/docker-compose.coolify.yml`. Set `DATABASE_URL` (the internal URL of that Postgres), `PUBLIC_URL` and `OWNER_LOGIN`, and give the
`server` service your domain with port 3000: `https://torii.example.com:3000`. Leave **Connect to predefined network** off:
only the server should reach the databases. Before the first deploy, take **Build time** off
`DATABASE_URL`, `ANTHROPIC_API_KEY` and the two `SERVICE_HEX_*`, or their values end up in the images. To sign in to Claude Code, use the terminal of the `claude` container.

**About Claude accounts.** Torii runs the official Claude Code and never sees the credentials of a subscription:
you sign in to it directly. Anthropic asks products built on Claude to use API keys, and says subscriptions are for
ordinary, individual use. Read [their terms](https://code.claude.com/docs/en/legal-and-compliance) before
choosing a subscription.

**Organizations.** Install the app on each one. If you are not an owner, GitHub sends them the request. The
code under review is sent to Anthropic and OpenAI, so check that you are allowed to do that.

**A GitHub App of your own.** To not depend on Torii by Sugomi, create an app on GitHub with **Device Flow** on,
no webhook, and these repository permissions: pull requests (read and write) and contents (read only). Then set
`GITHUB_APP_CLIENT_ID` and `GITHUB_APP_SLUG`.

**Starting over.** If you lose `SECRET_KEY`, make Torii forget what it saved and open the panel again:
`docker compose exec postgres psql -U torii -c "DELETE FROM settings WHERE key IN ('account', 'claude_key')"`
(with your own database, run that `DELETE` there)

## Security

A pull request is untrusted input, and it is read by an AI that can be talked into things. So:

- Reviewers run in their own containers, without the GitHub token and without access to the database.
- They can only read: the changed code and the diff, on a read-only mount. Nothing from the pull request
  is executed. Symlinks are turned into plain files.
- Claude Code gets only its read and search tools, kept inside that folder. Codex runs under a permission
  profile that hides the rest of the disk, its own credentials included. That sandbox needs namespaces
  Docker blocks by default, so the `codex` container runs with `seccomp=unconfined` and `apparmor=unconfined`,
  without capabilities.
- The GitHub App can read code and pull requests and write reviews, only on the repositories you chose. Only
  `OWNER_LOGIN` can sign in.
- Torii by Sugomi is shared: your tokens stay in your installation, but whoever maintains the app holds its
  private key, and with it could do the same on every repository where it is installed. With an app of your own,
  only you hold that key.
- Only type on GitHub a code that your own Torii is showing you. Whoever sent you one would sign in as you.
- Its tokens last 8 hours and are renewed. Those tokens and your Anthropic API key are encrypted in the
  database with `SECRET_KEY`.

What reaches GitHub is what you select, so read it before publishing. With the autopilot on, that is only true for
the first review: the next ones are published without you.

## Development

```sh
mise install && pnpm install
pnpm dev     # everything in Docker, reloading as you edit: http://localhost:5173
pnpm db      # only Postgres, enough for the tests
pnpm test    # Vitest: real server, runner, Postgres and git; fake GitHub and AIs
pnpm check   # types, then the rules of sugomi.json
```

`pnpm dev` only needs `OWNER_LOGIN` in `.env`. Its data and sign-ins are separate
from the real installation: add `-f infra/docker-compose.dev.yml` to the Claude Code command above. After changing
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
| `apps/runner` | Runs the Claude Code and Codex CLIs. The only part with access to them |
| `packages/shared` | Types used by all of them |
| `infra` | The Dockerfile, and one compose file for each: production, Coolify and development |

## License

MIT
