# Contributing

Bugs and ideas are welcome as issues. For anything bigger than a fix, open one before the code, so nobody works for nothing.

1. Start it with the steps in [Development](README.md#development).
2. Before the pull request, run `pnpm check`, `pnpm test` and `pnpm build`. CI runs the same.
3. Read the [architecture](docs/architecture.md) and its decisions. `pnpm check` refuses what breaks them.
4. Something the user can notice needs a test, and its texts in every language of `apps/web/public/locales`.

Titles of commits and pull requests follow [Conventional Commits](https://www.conventionalcommits.org), such as `fix: keep the undone findings`.

Security problems go through [another way](SECURITY.md). What you send is under the [MIT license](LICENSE).
