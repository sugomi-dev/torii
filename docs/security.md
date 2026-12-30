# How Torii keeps things apart

A pull request is untrusted input, and it is read by an AI that can be talked into things, on a computer with everything of yours. So:

**The code under review**

- Nothing from a pull request is executed. Torii downloads it with git, and turns symlinks into plain files.
- Claude Code gets only its read and search tools, kept inside the folder of the review. It ignores your hooks, plugins and `CLAUDE.md`, and the ones
  the pull request brings.
- Codex reads through commands, so it runs under a permission profile that shows it only that folder and the basics of the system. It can't write.
- **Test** in Settings asks each AI to read a file outside its folder, and tells you if it could. Do it again after updating one of them.
- This is the sandbox of each CLI, not a container or another user of the system. A hole in it would reach what your user can read.

**Your accounts**

- Torii asks `gh` for its token when it needs one, and keeps it only in memory. That token can do what your `gh` can, which is more than Torii uses.
- The AIs never get that token. They start without the variables of your terminal, except the few they need.
- Each AI uses its own sign-in. Torii doesn't read or change the settings of `gh`, Claude Code or Codex.

**The panel**

- It only answers this computer, at `127.0.0.1`. Each window opens with a link that works once, for 2 minutes, and other sites can't use it.
- Other users of the same computer can't open it. Programs that run as you can read the files of Torii, like any other of yours.
- Reviews, with parts of the code, stay in `~/.local/share/torii`, not encrypted. Delete that folder to delete everything.

What reaches GitHub is what you select, so read it before publishing. With the autopilot on, that is only true for
the first review: the next ones are published without you.
