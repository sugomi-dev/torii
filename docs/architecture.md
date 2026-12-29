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

## Inside the server, from the top down

A file imports only what is below it. A new one is with `accounts` until it gets its own place in `layers.order`.

| | |
|---|---|
| `main` → `app` → `router` | Starts it, HTTP, and the API |
| `poller` | Asks GitHub for news |
| `executor` | Runs the steps of a review |
| `accounts`, `workspace`, `runner-client` | Sign-in, the downloaded code, and the AIs |
| `claude-key`, `github` | The saved key, and the GitHub API |
| `db` | All the SQL |
| `findings`, `follow`, `flow`, `prompts`, `diff` | The rules of a review. They do no I/O |
| `config`, `secrets`, `refused` | Used by all of them |
