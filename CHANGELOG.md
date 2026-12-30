# Changelog

What changes for whoever uses Torii. The versions follow [Semantic Versioning](https://semver.org): before 1.0, a new
minor version can ask something of you when you update, and this page says what.

## [0.7.0](https://github.com/sugomi-dev/torii/compare/v0.6.0...v0.7.0) (2026-12-30)


### Features

* your own open pull requests can start from the list ([#27](https://github.com/sugomi-dev/torii/issues/27)) ([c623192](https://github.com/sugomi-dev/torii/commit/c6231920f03fe1baf3ee71a1d650e8179ad35ac9))

## [0.6.0](https://github.com/sugomi-dev/torii/compare/v0.5.0...v0.6.0) (2026-12-30)


### Features

* torii update installs the newest version ([#23](https://github.com/sugomi-dev/torii/issues/23)) ([d1f24fe](https://github.com/sugomi-dev/torii/commit/d1f24fe40580946ef19ccff628dbe9726a6a5513))

## [0.5.0](https://github.com/sugomi-dev/torii/compare/v0.4.0...v0.5.0) (2026-12-30)


### Features

* the first screen lists the pull requests that wait for you ([#21](https://github.com/sugomi-dev/torii/issues/21)) ([d126eb4](https://github.com/sugomi-dev/torii/commit/d126eb40a92376d29eb57bd82628e1d056396676))

## [0.4.0](https://github.com/sugomi-dev/torii/compare/v0.3.0...v0.4.0) (2026-12-30)


### ⚠ BREAKING CHANGES

* nothing is moved from 0.3: the reviews on the panel, the settings and the flow start again. What was published is on GitHub. The old database folder in Torii's data folder can be deleted

### Features

* discuss a note about a repository with an AI, which adjusts it ([#14](https://github.com/sugomi-dev/torii/issues/14)) ([e1858ec](https://github.com/sugomi-dev/torii/commit/e1858ec9284cc9da01567efd3a2f06a6723a0066))
* each finding shows its code ([#17](https://github.com/sugomi-dev/torii/issues/17)) ([8e61cf1](https://github.com/sugomi-dev/torii/commit/8e61cf14e6d8f3ae8270f02577439a8a7531e0fd))
* keep everything in one SQLite file ([#11](https://github.com/sugomi-dev/torii/issues/11)) ([8f53fb0](https://github.com/sugomi-dev/torii/commit/8f53fb01cfe826ab1046326691ded283b4f2c4c5))
* torii stays on in the background, and torii doctor says what is wrong ([#15](https://github.com/sugomi-dev/torii/issues/15)) ([47b1eb1](https://github.com/sugomi-dev/torii/commit/47b1eb18ae6f3e4e68f9c3e5862b0f082a131683))
* Torii studies each repository, and learns from what you decide ([#13](https://github.com/sugomi-dev/torii/issues/13)) ([aaf240a](https://github.com/sugomi-dev/torii/commit/aaf240aa5fa4c889deb84f4f955256871242bdf0))


### Bug Fixes

* the browser always shows the panel of the version that is running ([#16](https://github.com/sugomi-dev/torii/issues/16)) ([fe5d09c](https://github.com/sugomi-dev/torii/commit/fe5d09c42ebbabcf3b51727c8115494c107c50b9))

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
