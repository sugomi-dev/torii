# Security

A pull request is untrusted input, and it is read by an AI that can be talked into things, on a computer with everything of yours. So:

## The code under review

- Nothing from a pull request is executed. Torii downloads it with git, and turns symlinks into plain files.
- Claude Code gets only its read and search tools, kept inside the folder of the review. It ignores your hooks, plugins and `CLAUDE.md`, and the ones the pull request brings.
- Codex reads through commands, so it runs under a permission profile that shows it only that folder and the basics of the system. It can't write.
- **Test** in Settings asks each AI to read a file outside its folder, and tells you if it could. Do it again after updating one of them.
- This is the sandbox of each CLI, not a container or another user of the system. A hole in it would reach what your user can read.

## What is learned about a repository

- The study reads the code from before the pull request, so its author can't write the notes.
- After that, only what you select, change or say in the discussion teaches. The AI that turns it into notes sees no code and nothing of the pull request except the titles and files of the findings. Those come from an AI that read the code, so look at **Repositories** now and then.
- When you discuss a note, the AI reads the main code of the repository, never a pull request. That copy is removed 15 minutes after the last question, or when Torii starts again.
- What you wrote or removed is never changed by an AI on its own. What the autopilot decides teaches nothing.

## Your accounts

- Torii asks `gh` for its token when it needs one, and keeps it only in memory. That token can do what your `gh` can, which is more than Torii uses.
- The AIs never get that token. They start without the variables of your terminal, except the few they need.
- Each AI uses its own sign-in. Torii doesn't read or change the settings of `gh`, Claude Code or Codex.

## In the background

- `torii --activate` makes a service of your user, not of the system. Its file has your `PATH`, proxy and the folders of the programs, and never a token.
- Its log is `torii.log`, in the [folder of Torii](./reference#files). It can have names of repositories, and stays there: nothing is sent anywhere.

## The panel

- It only answers this computer, at `127.0.0.1`. Each window opens with a link that works once, for 2 minutes, and other sites can't use it.
- Other users of the same computer can't open it. Programs that run as you can read the files of Torii, like any other of yours.
- Reviews, with parts of the code, stay in the [folder of Torii](./reference#files), not encrypted. Delete that folder to delete everything.

## What reaches GitHub

It is what you select, so read it before publishing. With the autopilot on, that is only true for the first review: the next ones are published without you.

## Found a hole?

[Tell us in private](https://github.com/sugomi-dev/torii/blob/main/SECURITY.md), not in an issue.
