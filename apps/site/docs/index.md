# Getting started

When someone asks for your review, Torii has the code read before you open it. Claude Code and Codex look for problems, you discuss what they found, and the final list goes to GitHub under your name.

It runs on your computer, with the `gh`, `claude` and `codex` you already use. There is no server of ours, no key to copy, and nothing to install in your organization.

## What you need

- Linux, macOS, or Windows with WSL.
- [Node.js](https://nodejs.org) 24 or newer.
- `git`, and the [GitHub CLI](https://cli.github.com) signed in with `gh auth login`.
- [Claude Code](https://code.claude.com/docs/en/setup) or [Codex](https://developers.openai.com/codex/cli), signed in. One is enough.

::: tip On Windows
Install everything inside WSL: Node.js, `git`, `gh`, the AIs and Torii. The panel opens in the browser of Windows.
:::

## Install

```sh
npm install -g @sugomi-js/torii
torii
```

A window opens with the panel. Keep the terminal open while you use it, or [keep Torii on in the background](./background).

## Your first review

The panel lists the pull requests that already wait for your review, the ones with recent activity first. Choose one and click **Start review**.

Below are the ones you opened, if you want to know what a reviewer would say before anyone reads them. Those never start by themselves. For any other, paste its link.

If `gh` or the AIs are not signed in on this computer, the panel shows what is missing instead of the list. Open **Settings** to see what was found, and the command to sign in.

The review takes a few minutes. You can close the panel meanwhile: what counts is that Torii is running. When it is ready, the review goes to **Waiting for you**, and nothing was posted on GitHub yet. [Deciding a review](./reviews) shows what to do from there.

::: info The first one takes longer
In the first review of a repository, an AI also studies its main code and writes notes about how the project works, which guide this review and the next ones. See [how that is done, and where to check it](./repositories).
:::

## From then on

Torii asks GitHub every minute for pull requests that wait for your review, and starts by itself. If it was off when someone asked, it catches up when it starts.

What was already waiting for you before the first use is only listed. Reviewing all of it at once could spend the usage of your AI, so you choose which ones to start.

## Before you use it at work

The code of each review goes from your computer to the AI that reads it, Anthropic or OpenAI, under your own account. Only review code of others if you may send it there.
