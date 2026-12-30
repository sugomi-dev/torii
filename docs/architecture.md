# Architecture

`sugomi.json` has the rules, and `pnpm check` fails when the code breaks one. Why they exist is in
[decisions](decisions). The diagrams and those pages are generated: `pnpm docs:graph` updates them.

An arrow means "imports", and a dotted one, only types.

## The parts

<!-- sugomi:map:start .. --depth 2 --exclude vitest.config.ts -->
```mermaid
flowchart LR
  n3["scripts/"]
  subgraph s0["apps"]
    n0["server/"]
    n1["web/"]
  end
  subgraph s1["packages"]
    n2["shared/"]
  end
  subgraph s2["site"]
    n4["public/"]
  end
  n0 --> n2
  n1 -.-> n0
  n1 --> n2
```
<!-- sugomi:map:end -->

The server and the runner talk over HTTP, so there is no arrow between them.

## Inside the server

One folder for each domain, and in it everything about that subject:

| | |
|---|---|
| `inbox` | The pull requests waiting for a review, and asking GitHub for news |
| `reviews` | The steps of a review, its findings and its discussion |
| `follows` | What was left open in a published review |
| `knowledge` | What Torii knows about each repository: studied in its code, learned from the user, or written by them |
| `flows` | The steps the user chose |
| `tools` | The programs of the computer: where they are, who is signed in, and how the user wants them |
| `engines` | The AIs: how each one is started and read, and whose turn it is |
| `github` | The API of GitHub, with the token of gh |
| `settings` | What the user chose, by name |

A domain has the files it needs of these:

| | |
|---|---|
| `schema.ts` | Its tables, in Drizzle |
| `repository.ts` | What is kept, as an interface. The other files only know this one |
| `drizzle-repository.ts` | How it is kept. |
| `router.ts` | Its part of the API |
| the others | Its rules and services |

Around them, `platform` has what knows no domain (configuration, the database, starting programs, opening the window), `api/trpc.ts`
refuses who did not come from a link of this Torii, and `repositories.ts`, `torii.ts`, `router.ts` and `app.ts` put everything together. `engine.ts` keeps it running, `doctor` looks for what is wrong, and `main.ts` is the command.

The panel is split in the same way, with `common` for what every part uses.

## The database

The tables are described in the `schema.ts` of each domain. After changing one, `pnpm db:generate --name what-changed` writes the migration
in `apps/server/migrations`. Read it before committing: moving data is up to you. The server applies what is missing when it starts, all or nothing.
Never edit one that was released.
