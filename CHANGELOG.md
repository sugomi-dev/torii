# Changelog

What changes for whoever uses Torii. The versions follow [Semantic Versioning](https://semver.org): before 1.0, a new
minor version can ask something of you when you update, and this page says what.

## [0.3.0](https://github.com/sugomi-dev/torii/compare/v0.2.0...v0.3.0) (2026-12-30)


### Features

* an optional step checks the findings before you read them ([#10](https://github.com/sugomi-dev/torii/issues/10)) ([903f54a](https://github.com/sugomi-dev/torii/commit/903f54a2530a6dd3417bdac96398dc9ba4d2bcdb))


### Bug Fixes

* a review ends when its pull request is merged or closed ([#8](https://github.com/sugomi-dev/torii/issues/8)) ([5946029](https://github.com/sugomi-dev/torii/commit/594602926a53fcb4c87baa247d3c753cc6c9a9d6))

## [0.2.0](https://github.com/sugomi-dev/torii/compare/v0.1.0...v0.2.0) (2026-12-30)


### ⚠ BREAKING CHANGES

* the hosted version is gone, with its Docker images, invitations, API keys and Gemini. Nothing is moved from a 0.1 installation; what it published is on GitHub
* run on your computer, with the gh, claude and codex you already use ([#3](https://github.com/sugomi-dev/torii/issues/3))

### Features

* notices come from the browser, instead of by email ([b4274cc](https://github.com/sugomi-dev/torii/commit/b4274ccad8955f4714de514c763c52a0840c3551))
* review what is asked from your teams too, if you want ([b4274cc](https://github.com/sugomi-dev/torii/commit/b4274ccad8955f4714de514c763c52a0840c3551))
* run on your computer, with the gh, claude and codex you already use ([#3](https://github.com/sugomi-dev/torii/issues/3)) ([b4274cc](https://github.com/sugomi-dev/torii/commit/b4274ccad8955f4714de514c763c52a0840c3551))
* Settings shows which programs were found, tests them, and lets you choose the account, the model and where they are ([b4274cc](https://github.com/sugomi-dev/torii/commit/b4274ccad8955f4714de514c763c52a0840c3551))
* the hosted version is gone, with its Docker images, invitations, API keys and Gemini. Nothing is moved from a 0.1 installation; what it published is on GitHub ([b4274cc](https://github.com/sugomi-dev/torii/commit/b4274ccad8955f4714de514c763c52a0840c3551))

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
