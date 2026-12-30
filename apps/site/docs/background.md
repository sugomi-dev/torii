# Keeping it on

Torii only looks for requests while it is running. To keep it on without a terminal:

```sh
torii --activate
```

If Torii is open in a terminal, close it there first with <kbd>Ctrl</kbd>+<kbd>C</kbd>.

From then on it runs in the background, comes back by itself if it stops, and starts:

| | |
|---|---|
| **Linux** | With the computer. It needs systemd. If the system doesn't allow that, it starts when you sign in, and the command tells you. |
| **macOS** | When you sign in. |
| **Windows** | When WSL starts, and it goes on while WSL is open. |

## Open the panel

```sh
torii
```

With Torii on in the background, this only opens the panel. You can close the window and the terminal.

## Turn it off

```sh
torii --deactivate
```

It stops, and doesn't start by itself anymore. Your reviews, settings and notes stay.

## Update

```sh
torii update
```

It installs the newest version from npm and, if Torii is on in the background, starts it again. A review that was running goes on, repeating the step it was in. If Torii is open in a terminal, close it there and run `torii` again.

It updates the copies installed with `npm install -g`. For another way, such as pnpm, use that program: the next `torii` notices the new version, and starts it.

::: info Since 0.6.0
Older versions don't have this command. To leave one of them, run `npm install -g @sugomi-js/torii@latest` and then `torii`.
:::

## Sign-ins and variables

The background keeps your `PATH`, proxy and the folders of the programs as they were when you ran `--activate`. Run it again after you change one of them.

Tokens are never kept. If you sign in with a variable, such as `GH_TOKEN` or `ANTHROPIC_API_KEY`, the background doesn't have it, and the command warns you. Sign in with the program itself: `gh auth login`, `claude auth login` or `codex login`.

## systemd in WSL

If `--activate` says that WSL doesn't have systemd on, put this in `/etc/wsl.conf`:

```ini
[boot]
systemd=true
```

Then run `wsl --shutdown` in Windows, which closes everything that is open in WSL. Open it again, and repeat `torii --activate`.
