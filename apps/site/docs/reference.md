# Reference

## Commands

| | |
|---|---|
| `torii` | Opens the panel, and starts Torii if it is not running. |
| `torii --no-open` | Shows the address instead of opening a window. |
| `torii --activate` | Keeps it on in the background, also after a restart. |
| `torii --deactivate` | Turns the background off. |
| `torii update` | Installs the newest version, and starts it again if it is on in the background. |
| `torii doctor` | Looks for what is wrong. Exits with 1 when something keeps Torii from working. |
| `torii --version` | Shows the installed version. |
| `torii --help` | Shows the commands. |

## Variables

| | | |
|---|---|---|
| `TORII_PORT` | Port of the panel, only for this computer | `4117` |
| `TORII_DATA_DIR` | Where everything is kept | see below |

## Files

Everything is in one folder:

- **Linux and WSL:** `~/.local/share/torii`, or `torii` inside `XDG_DATA_HOME`
- **macOS:** `~/Library/Application Support/torii`

| | |
|---|---|
| `torii.db` | Reviews, settings, flow and notes, in SQLite |
| `workspaces/` | The code of the reviews that are open |
| `torii.log` | What Torii says when it runs in the background |
| `key` | Proves that a command of the terminal is yours. Don't share it. |

Close Torii before you copy the folder, for a backup. To delete everything, run `torii --deactivate` and delete it.

## Limits

| | |
|---|---|
| Looks for requests | every minute |
| AI steps at the same time | 2 |
| Each AI step | 20 minutes |
| Steps in a flow | 8 |
| Quiet time before another round | 5 minutes |
| Rounds in a row for the autopilot | 10 |

## Uninstall

```sh
torii --deactivate
npm uninstall -g @sugomi-js/torii
```

Then delete the folder above, if you don't want to keep your reviews.
