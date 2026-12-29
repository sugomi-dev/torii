# How Torii keeps things apart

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
- With a ChatGPT plan, the server keeps the sign-in encrypted and gives the runner only a token that lasts an hour. The runner keeps that token too, and gives
  Codex a password that works only for that job.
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
