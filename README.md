<p align="center">
  <a href="https://torii.sugomi.dev"><img src=".github/assets/banner.png" alt="Torii: pull requests, read before they reach you" width="100%"></a>
</p>

<p align="center">
  <a href="https://torii.sugomi.dev">Website</a> ·
  <a href="#run-your-own">Run your own</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="docs/security.md">Security</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

**Someone asks for your review, and Torii has the code read before you open it.** Claude Code, Codex and Gemini look for
bugs and security problems, you argue with what they found, and the final list goes to GitHub under your name.
Nothing in a first review is posted until you decide.

![A review running: Claude Code looks for bugs while Codex looks for security problems](.github/assets/running.png)

## How it works

1. **It notices.** Torii asks GitHub every minute for pull requests waiting for you. No webhooks, and no admin rights on
   the repositories.
2. **The AIs read.** Each step looks for one thing, with the AI you choose. They run side by side, and you can watch what each one opens.
3. **You decide.** Pick the findings that matter and publish them as a comment, a request for changes or an approval.
4. **It follows up.** When the author answers or pushes, every open finding is checked again: fixed, not a problem,
   accepted or still open. Torii drafts the answers.

## Argue with the review

Ask why something is a problem, or ask for a change: *"put them in Portuguese and make f3 low"*. The list changes as you talk, every
change can be undone, and what is on the list is what gets published.

![The findings of a review, next to the message, the decision and the discussion with the AI](.github/assets/decision.png)

## Make it yours

- **Your own flow.** Add steps, write what each one looks for, and choose who does it. When an AI runs out of usage, another takes its place.
- **Your language.** The panel is in English and Portuguese. Reviews follow the language of the pull request, or the one you pick.
- **Autopilot, if you want.** You decide the first review and Torii takes the next rounds, up to the approval. It approves in your name based on
  what an AI concluded, so think twice where an approval alone is enough to merge.
- **Your team.** Invite people by their GitHub username. Each one has their own GitHub, AIs, flow and reviews.
- **Notices by email** when a review is ready for you, if you set up a mail server.

![The flow editor, with a step for bugs, one for security and one for performance, each with its own AI](.github/assets/flow.png)

## The AIs

One is enough, and each person uses their own account.

| | API key | Your own plan |
|---|---|---|
| **Claude Code** | [Claude Console](https://platform.claude.com/settings/keys) | Only for the owner, by signing in to Claude Code on the server ([read this first](docs/self-hosting.md#about-claude-accounts)) |
| **Codex** | [OpenAI Platform](https://platform.openai.com/api-keys) | Only for the owner, with **Continue with ChatGPT**. Torii is an app of its own there, and you choose how much it may use |
| **Gemini** | [Google AI Studio](https://aistudio.google.com/apikey) | No |

For private code, use a Gemini key of a project with billing on: with the free quota, Google can use what it receives to improve its products, and
people may read it.

## Run your own

You need Docker with Compose.

```sh
git clone https://github.com/sugomi-dev/torii.git && cd torii
cp .env.example .env    # fill in the first part
docker compose up -d
```

Open the address in `PUBLIC_URL`, sign in with GitHub, choose the repositories, and connect an AI. The first request can come from the link of any
pull request in them, even your own.

HTTPS, a database of your own, Coolify, email and everything else are in [Running your own Torii](docs/self-hosting.md).

Would you rather not run anything? [torii.sugomi.dev](https://torii.sugomi.dev) is by invitation for now: write to
[contact@sugomi.dev](mailto:contact@sugomi.dev).

## What it can touch

- **On GitHub:** it reads code and pull requests and writes reviews, only on the repositories you choose. It can't change code.
- **The code under review** is never executed. The AIs read it in containers without your GitHub access, and it goes only to the AIs you connect.
- **Your keys** are encrypted, and used only in your reviews.

An AI that reads untrusted code can be talked into things, so [how Torii keeps things apart](docs/security.md) is worth a read. Found a hole?
[Tell us in private](SECURITY.md).

## License

[MIT](LICENSE). A tool by [Sugomi](https://sugomi.dev).
