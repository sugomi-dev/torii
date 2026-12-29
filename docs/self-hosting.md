# Running your own Torii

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
   - **Codex:** click **Continue with ChatGPT** and allow Torii. The last page won't load, and that is expected: paste its
     address in the settings to finish. In ChatGPT, Torii is an app of its own: in **Settings → Usage** you choose how much of the plan it may use.
   - **Claude Code:** sign in to it on the server with
     `docker compose exec claude claude auth login`.

   Gemini takes only an API key, from [Google AI Studio](https://aistudio.google.com/apikey). For private code, use one of a project with billing
   on: with the free quota, Google can use what it receives to improve its products, and people may read it.

Requests that were already waiting are listed with a **Review** button; from then on, new ones start on
their own.

## Other people

Invite them in **Settings** by their GitHub username. They sign in with their own GitHub, and connect the AIs with their own
API keys. Plans of Claude and ChatGPT are not offered to them: the terms of both don't allow it on a server somebody else controls. You can't see
their reviews in the panel, but whoever controls the server can reach what is in it.

## Notices by email

Set `SMTP_URL` and `MAIL_FROM` in `.env`, and each person can ask in **Settings** to be told when a review is ready or
fails. The email has the repository, number and title of the pull request, never code or findings, and goes through the server you chose.

## Updating

Read what changed in the [changelog](../CHANGELOG.md), then `git pull` and `docker compose up -d --build`. To stay on a version instead of following `main`,
run `git fetch --tags && git checkout v0.1.0`, with the version you want, in place of `git pull`. The database is updated by itself when the new version starts, and there is no way back. Make a backup first.

## Coolify

Create a Postgres, then an application from the repository with the Docker Compose build pack, the
base directory `/infra` and the file `/docker-compose.coolify.yml`. Set `DATABASE_URL` (the internal URL of that Postgres), `PUBLIC_URL` and `OWNER_LOGIN`, and give the
`server` service your domain with port 3000: `https://torii.example.com:3000`. Leave **Connect to predefined network** off:
only the server should reach the databases. Before the first deploy, take **Build time** off
`DATABASE_URL`, `ANTHROPIC_API_KEY`, `SMTP_URL` and the two `SERVICE_HEX_*`, or their values end up in the images. To sign in to Claude Code, use the terminal of the `claude` container.

## About Claude accounts

Torii runs the official Claude Code and never sees the credentials of a subscription:
you sign in to it directly. Anthropic asks products built on Claude to use API keys, and says subscriptions are for
ordinary, individual use. Read [their terms](https://code.claude.com/docs/en/legal-and-compliance) before
choosing a subscription.

## Organizations

Install the app on each one. If you are not an owner, GitHub sends them the request. The
code under review is sent to Anthropic, OpenAI or Google, whichever you connect, so check that you are allowed to do that.

## A GitHub App of your own

To not depend on Torii by Sugomi, create an app on GitHub with **Device Flow** on,
no webhook, and these repository permissions: pull requests (read and write) and contents (read only). Then set
`GITHUB_APP_CLIENT_ID` and `GITHUB_APP_SLUG`.

## Starting over

If you lose `SECRET_KEY`, make Torii forget what it saved and open the panel again:
`docker compose exec postgres psql -U torii -c "DELETE FROM settings WHERE key IN ('account', 'claude_key', 'codex_key', 'gemini_key', 'chatgpt')"`
(with your own database, run that `DELETE` there)
