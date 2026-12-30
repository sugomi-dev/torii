# When something is wrong

Start here:

```sh
torii doctor
```

It checks the versions, the database, the port, the background, the programs and their sign-ins, GitHub, and the last steps that failed. It changes nothing.

- **✓** is fine.
- **!** deserves attention, but Torii works.
- **✗** keeps Torii from working. The line below, with an arrow, says what to do.

## Ask for help

Paste the whole report in [an issue](https://github.com/sugomi-dev/torii/issues/new). Names of repositories and accounts, e-mails and tokens are taken out, but it can't recognize everything: read it before you send it.

## Common problems

### A program is not found

Torii looks in your `PATH` and in the usual folders. If the program is elsewhere, put its path in **Settings**, in **Configure**. If it works in the terminal and not in the background, run `torii --activate` again, so that it takes the current `PATH`.

### Not signed in

```sh
gh auth login
claude auth login
codex login
```

Then use **Look again** in Settings.

### The port is being used by another program

Choose another one, and use it in every command:

```sh
TORII_PORT=4118 torii --activate
```

### The panel asks to open Torii from a terminal

The panel only opens through the link that `torii` makes, which works once, for 2 minutes. Run `torii` again. If no window opens, `torii --no-open` shows the address to paste in the browser.

### A review didn't start by itself

- Torii only looks while it is running. `torii doctor` shows if it is.
- The request has to be for you by name. For your teams, turn it on in [Settings](./settings#requests).
- What was already waiting before the first use is in **Requested**, for you to start.

### A step failed

Open the review and click the step to see the reason.

- **No usage left:** wait, or run it again with another AI.
- **Stopped after 20 minutes:** the pull request is probably too big for one step. Run it again, with another AI if you have one.

### The account of gh can't see the pull request

The account that `gh` uses has no access to that repository. If you have more than one signed in, choose it in **Settings**, in the **Configure** of `gh`.

### GitHub refused to close a conversation

The review was published. The panel shows a link to finish it on GitHub.
