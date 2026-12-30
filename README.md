<p align="center">
  <a href="https://torii.sugomi.dev"><img src="https://raw.githubusercontent.com/sugomi-dev/torii/main/.github/assets/banner.png" alt="Torii: pull requests, read before they reach you" width="100%"></a>
</p>

<p align="center">
  <a href="https://torii.sugomi.dev">Website</a> ·
  <a href="#install">Install</a> ·
  <a href="https://github.com/sugomi-dev/torii/blob/main/CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/sugomi-dev/torii/blob/main/docs/security.md">Security</a> ·
  <a href="https://github.com/sugomi-dev/torii/blob/main/CONTRIBUTING.md">Contributing</a>
</p>

**Someone asks for your review, and Torii has the code read before you open it.** Claude Code and Codex look for bugs and
security problems, you argue with what they found, and the final list goes to GitHub under your name.
Nothing in a first review is posted until you decide.

It runs on your computer, with the `gh`, `claude` and `codex` you already use. No server, no key to copy, and nothing to install in your organization.

![A review running: Claude Code looks for bugs while Codex looks for security problems](https://raw.githubusercontent.com/sugomi-dev/torii/main/.github/assets/running.png)

## Install

You need [Node.js](https://nodejs.org) 24 or newer, on Linux, macOS or WSL, and:

- `git` and the [GitHub CLI](https://cli.github.com), signed in with `gh auth login`;
- [Claude Code](https://code.claude.com/docs/en/setup) or [Codex](https://developers.openai.com/codex/cli), signed in. One is enough.

```sh
npm install -g @sugomi-js/torii
torii
```

A window opens. **Settings** shows what was found on your computer, and tests each program. Then paste the link of any pull request, even your own.

Torii works while it is running. When it starts, it catches up with what was asked in the meantime. Run `torii` again to get the window back.

To keep it on without a terminal:

```sh
torii --activate    # stays on in the background, and starts by itself
torii               # now only opens the panel
torii --deactivate  # turns it off
```

It starts with the computer on Linux (it needs systemd), when you sign in on macOS, and with WSL on Windows. After an update, `torii` starts the new version.

**Something wrong?** `torii doctor` checks the programs, the sign-ins, the database and the last failures, and says how to fix what it can. Paste what it writes in
[an issue](https://github.com/sugomi-dev/torii/issues/new): names of repositories and accounts, e-mails and tokens are taken out, but read it before you send it.

## How it works

1. **It notices.** Torii asks GitHub every minute for pull requests waiting for you.
2. **The AIs read.** Each step looks for one thing, with the AI you choose. They run side by side, and you can watch what each one opens.
3. **You decide.** See each finding next to its code, pick the ones that matter and publish them as a comment, a request for changes or an approval.
4. **It follows up.** When the author answers or pushes, every open finding is checked again: fixed, not a problem,
   accepted or still open. Torii drafts the answers.

## It gets to know your repositories

In the first review of a repository, an AI studies its main code: how it is organized, its conventions, how it is tested. The next reviews start from
those notes, and change them with what you turn down and what you explain. **Repositories** shows everything Torii learned and where it came from. Edit a note, remove it, or discuss it with an AI that checks the code and adjusts it as you talk. What you correct stays as you wrote it.

All of it is on your computer. The repository needs no configuration file, and nobody there has to know about Torii.

## Argue with the review

Ask why something is a problem, or ask for a change: *"put them in Portuguese and make f3 low"*. The list changes as you talk, every
change can be undone, and what is on the list is what gets published.

![The findings of a review, next to the message, the decision and the discussion with the AI](https://raw.githubusercontent.com/sugomi-dev/torii/main/.github/assets/decision.png)

## Make it yours

- **Your own flow.** Add steps, write what each one looks for, and choose who does it. When an AI runs out of usage, another takes its place.
- **A second opinion, if you want.** Add *Check findings* to the flow, and an AI tries to prove each finding wrong before you read it. What it rules out is kept aside with the reason, and you can bring it back.
- **Your programs.** Choose the account of `gh`, the model of each AI, and where each program and its settings are.
- **Your language.** The panel is in English and Portuguese. Reviews follow the language of the pull request, or the one you pick.
- **Autopilot, if you want.** You decide the first review and Torii takes the next rounds, up to the approval. It approves in your name based on
  what an AI concluded, so think twice where an approval alone is enough to merge.
- **Notices** of the browser when a review is ready for you.

![The flow editor, with a step for bugs, one for security and one for performance, each with its own AI](https://raw.githubusercontent.com/sugomi-dev/torii/main/.github/assets/flow.png)

## What it can touch

- **On GitHub:** Torii uses the sign-in of `gh`, so it could do what you can. What it does is read code and pull requests, and write reviews.
- **The code under review** is never executed. The AIs only read it, without your GitHub access, and it goes only to the AIs you use.
- **On your computer:** each AI is limited to the folder of its review, and **Test** in Settings checks it. Reviews and settings stay in `~/.local/share/torii`.

Only review code of others with an AI if you may send it there. And an AI that reads untrusted code can be talked into things, so
[how Torii keeps things apart](https://github.com/sugomi-dev/torii/blob/main/docs/security.md) is worth a read. Found a hole?
[Tell us in private](https://github.com/sugomi-dev/torii/blob/main/SECURITY.md).

## License

[MIT](https://github.com/sugomi-dev/torii/blob/main/LICENSE). A tool by [Sugomi](https://sugomi.dev).
