# Changelog

What changes for whoever uses Torii. The versions follow [Semantic Versioning](https://semver.org): before 1.0, a new
minor version can ask something of you when you update, and this page says what.

## 0.2.0 (unreleased)

Torii now runs on your computer: `npm install -g @sugomi-dev/torii`.

- It uses the `gh`, `claude` and `codex` you are already signed in to. There is no GitHub App to install in an organization, and no key to copy.
- Settings shows which programs were found, tests them, and lets you choose the account, the model, and where they are.
- Notices come from the browser, instead of by email.
- You can also have reviewed what is asked from your teams.
- Gone: the hosted version, with its Docker images, invitations and API keys, and Gemini. Nothing is moved from a 0.1 installation; what it published is on GitHub.

## 0.1.0 (2026-12-29)

The first version.

### Reviews

- Torii notices when a pull request waits for your review, and starts by itself. You can also start one from a link.
- Claude Code, Codex and Gemini read the code side by side. When one has no usage left, another does its step.
- A panel shows each step as it runs, and what each AI opens.
- You discuss the findings, change them by asking, undo any change, and publish a comment, a request for changes or an approval.
- When the author answers or pushes, every open finding is checked again. With the autopilot on, Torii publishes those rounds by itself.
- The flow is yours: which steps there are, what each one looks for, and which AI does it.

### Accounts

- Sign in with GitHub, with access only to the repositories you choose. Torii can't change code.
- Invite people by their GitHub username. Each one has their own GitHub, AIs, flow and reviews.
- Every AI works with an API key. The owner can also use their Claude and ChatGPT plans; in ChatGPT, Torii is an app of its own, and you choose
  how much of the plan it may use.

### Running your own

- Docker Compose, with Postgres and HTTPS included or your own, and a file for Coolify.
- The panel is in English and Portuguese.
- Notices by email, with your own mail server.
