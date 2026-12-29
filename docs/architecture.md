# Architecture

`sugomi.json` has the rules, and `pnpm check` fails when the code breaks one. Why they exist is in
[decisions](decisions). The diagrams and those pages are generated: `pnpm docs:graph` updates them.

An arrow means "imports", and a dotted one, only types.

## The parts

<!-- sugomi:map:start .. --depth 2 --exclude vitest.config.ts -->
```mermaid
flowchart LR
  subgraph s0["apps"]
    n0["runner/"]
    n1["server/"]
    n2["web/"]
  end
  subgraph s1["packages"]
    n3["shared/"]
  end
  n0 --> n3
  n1 --> n3
  n2 -.-> n1
  n2 --> n3
```
<!-- sugomi:map:end -->

The server and the runner talk over HTTP, so there is no arrow between them.

## Inside the server

One folder for each domain, and in it everything about that subject:

| | |
|---|---|
| `users` | Who may sign in, and each person with what is theirs |
| `inbox` | The pull requests waiting for a review, and asking GitHub for news |
| `reviews` | The steps of a review, its findings and its discussion |
| `follows` | What was left open in a published review |
| `flows` | The steps each person chose |
| `engines` | The AIs: keys, the runners, and whose turn it is |
| `github` | The sign-in and the API of GitHub |
| `settings` | What each person chose or connected, by name |

A domain has the files it needs of these:

| | |
|---|---|
| `schema.ts` | Its tables, in Drizzle |
| `repository.ts` | What is kept, as an interface. The other files only know this one |
| `drizzle-repository.ts` | How it is kept. It sees the data of one person |
| `router.ts` | Its part of the API |
| the others | Its rules and services |

Around them, `platform` has what knows no domain (configuration, encryption, the connection to the database), `api/trpc.ts`
says who is asking, and `repositories.ts`, `router.ts` and `app.ts` put everything together.

The panel is split in the same way, with `common` for what every part uses.

## The database

The tables are described in the `schema.ts` of each domain. After changing one, `pnpm db:generate --name what-changed` writes the migration
in `apps/server/migrations`. Read it before committing: moving data is up to you. The server applies what is missing when it starts, all or nothing.
Never edit one that was released.
