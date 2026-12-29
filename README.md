# torii

Pull requests that ask for your review get one from Claude Code, Codex or Gemini first. You watch it run on a
graph, discuss the findings with the AI, and decide what goes to GitHub, under your name.

See it at [torii.sugomi.dev](https://torii.sugomi.dev), which is by invitation, or run your own.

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
- **Your accounts, your server.** Each person you invite has their own GitHub, AIs, flows and reviews.

## Install

You need Docker with Compose, and a domain if it runs on a VPS.

1. `git clone https://github.com/sugomi-dev/torii.git && cd torii`, then `cp .env.example .env` and fill it in.
   - **Database:** Postgres runs next to Torii by default. To use your own, change `DATABASE_URL` and
     take `postgres` out of `COMPOSE_PROFILES`. Torii creates its tables by itself, in an empty database.
   - **HTTPS:** add `https` to `COMPOSE_PROFILES`, and Caddy gets the certificate for your domain.
2. Start it with `docker compose up -d` and open the address in `PUBLIC_URL`.
3. Click **Sign in with GitHub** and type the code on GitHub. This uses the app
   [Torii by Sugomi](https://github.com/apps/torii-by-sugomi).
4. In **Settings**, install it on the repositories you choose.
5. Connect the reviewers in **Settings**. One is enough; a reviewer that fails doesn't stop the others.
   In **Flow** you choose the steps, what each one looks for and who does it; if that one is not connected or has no usage left, another does it.
   Each one takes an API key. As the owner, you can also use your own plans:
   - **Codex:** click **Sign in with ChatGPT**. On a VPS, the last page won't load, because it
     points to your own computer: paste its address in the settings to finish.
   - **Claude Code:** sign in to it on the server with
     `docker compose exec claude claude auth login`.

   Gemini takes only an API key, from [Google AI Studio](https://aistudio.google.com/apikey). For private code, use one of a project with billing
   on: with the free quota, Google can use what it receives to improve its products, and people may read it.

Requests that were already waiting are listed with a **Review** button; from then on, new ones start on
their own.

**Other people.** Invite them in **Settings** by their GitHub username. They sign in with their own GitHub, and connect the AIs with their own
API keys. Plans of Claude and ChatGPT are not offered to them: the terms of both don't allow it on a server somebody else controls. You can't see
their reviews in the panel, but whoever controls the server can reach what is in it.

**Notices by email.** Set `SMTP_URL` and `MAIL_FROM` in `.env`, and each person can ask in **Settings** to be told when a review is ready or
fails. The email has the repository, number and title of the pull request, never code or findings, and goes through the server you chose.

**Updating.** The database is updated by itself when the new version starts, and there is no way back. Make a backup first.

**Coolify.** Create a Postgres, then an application from the repository with the Docker Compose build pack, the
base directory `/infra` and the file `/docker-compose.coolify.yml`. Set `DATABASE_URL` (the internal URL of that Postgres), `PUBLIC_URL` and `OWNER_LOGIN`, and give the
`server` service your domain with port 3000: `https://torii.example.com:3000`. Leave **Connect to predefined network** off:
only the server should reach the databases. Before the first deploy, take **Build time** off
`DATABASE_URL`, `ANTHROPIC_API_KEY`, `SMTP_URL` and the two `SERVICE_HEX_*`, or their values end up in the images. To sign in to Claude Code, use the terminal of the `claude` container.

**About Claude accounts.** Torii runs the official Claude Code and never sees the credentials of a subscription:
you sign in to it directly. Anthropic asks products built on Claude to use API keys, and says subscriptions are for
ordinary, individual use. Read [their terms](https://code.claude.com/docs/en/legal-and-compliance) before
choosing a subscription.

**Organizations.** Install the app on each one. If you are not an owner, GitHub sends them the request. The
code under review is sent to Anthropic, OpenAI or Google, whichever you connect, so check that you are allowed to do that.

**A GitHub App of your own.** To not depend on Torii by Sugomi, create an app on GitHub with **Device Flow** on,
no webhook, and these repository permissions: pull requests (read and write) and contents (read only). Then set
`GITHUB_APP_CLIENT_ID` and `GITHUB_APP_SLUG`.

**Starting over.** If you lose `SECRET_KEY`, make Torii forget what it saved and open the panel again:
`docker compose exec postgres psql -U torii -c "DELETE FROM settings WHERE key IN ('account', 'claude_key', 'codex_key', 'gemini_key')"`
(with your own database, run that `DELETE` there)

## Security

A pull request is untrusted input, and it is read by an AI that can be talked into things. So:

- Reviewers run in their own containers, without the GitHub token and without access to the database.
- In them, each person is another Linux user with their own folder, and nobody can open the one of another. For that, the runner itself
  is root in its container, with only the capabilities to change user, change the owner of files, reach them, and stop processes. The AIs run without any.
- They can only read: the changed code and the diff, on a read-only mount. Nothing from the pull request
  is executed. Symlinks are turned into plain files.
- Claude Code gets only its read and search tools, kept inside that folder. Codex runs under a permission
  profile that hides the rest of the disk, its own credentials included. That sandbox needs namespaces
  Docker blocks by default, so the `codex` container runs with `seccomp=unconfined` and `apparmor=unconfined`,
  and what Codex runs has no capabilities.
- Gemini runs in Google's Antigravity CLI, in a container like the one of Codex. The commands it runs see only the workspace, can't write and
  have no network. They could read the API key in its environment, so the runner keeps the key and gives the CLI a password that
  works only for that job. Web search is refused.
- The GitHub App can read code and pull requests and write reviews, only on the repositories you chose. Only
  `OWNER_LOGIN` and who they invite can sign in.
- Torii by Sugomi is shared: your tokens stay in your installation, but whoever maintains the app holds its
  private key, and with it could do the same on every repository where it is installed. With an app of your own,
  only you hold that key.
- Only type on GitHub a code that your own Torii is showing you. Whoever sent you one would sign in as you.
- Its tokens last 8 hours and are renewed. Those tokens and the API keys are encrypted in the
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
| `apps/runner` | Runs the Claude Code, Codex and Antigravity (Gemini) CLIs. The only part with access to them |
| `packages/shared` | Types used by all of them |
| `infra` | The Dockerfile, and one compose file for each: production, Coolify and development |

## License

MIT
