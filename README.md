# Cinnabar

**Everything to do. Nothing to give up.**

Cinnabar is a local-first, open-source to-do app with end-to-end encrypted sync that you can host yourself.

**[Open the web app](https://app.cinnabar.app)** (no account needed) · [iPhone and iPad](https://apps.apple.com/app/id6836605379) · [Mac](https://cinnabar.app/download/mac) · [Website and docs](https://cinnabar.app)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://cinnabar.app/screenshots/nesting-dark.webp">
  <img alt="Cinnabar: a list of tasks nested three levels deep, with priorities, durations and deadlines, and saved views in the sidebar" src="https://cinnabar.app/screenshots/nesting-light.webp">
</picture>

- **Your data lives on your device.** Every device holds all your data and works offline; nothing to sign up for.
- **Custom task properties.** Text, numbers, durations, dates, yes/no, selects and more, on any task.
- **Deeply nestable subtasks**, with dates, repeats and reminders.
- **Powerful filtering and views.** A filter language, saved views, grouping and sorting, and rules for tasks dropped into a view.
- **AI assistants can use it, within limits you set.** A small service ([`apps/agent`](apps/agent/README.md)) lets Claude, or another assistant that speaks MCP, read and change your tasks. Each assistant has its own token and a limit on how much it may change before it must ask you, and every change it makes is signed with its name and can be undone. Released on its own (`agent-v…` releases).
- **End-to-end encrypted sync**, off until you turn it on: your devices exchange changes through a relay that only ever sees encrypted data. You can [run the relay yourself](https://cinnabar.app/docs/self-host-relay) on any small Linux server.
- **Keyboard-first.** Everything can be done without a mouse, and on the phone by touch.
- **No lock-in.** Export everything to one file of plain JSON at any time.
- **Mac, iPhone and iPad apps, and a web app** for any browser.

## How it's made

Cinnabar is a one-person project. I write it with Claude Code, Anthropic's coding agent, working to a written process: every behaviour is specified in [`docs/spec`](docs/spec) before it is built, every design decision is recorded in [`docs/adr`](docs/adr), the rules that keep synced data safe are enforced by automated checks, and every change to the code is reviewed independently before it is pushed. Sync is tested on two replicas for every way data can be written, and by long randomized "chaos" runs. Start at [`docs/README.md`](docs/README.md).

## Contributing

Bug reports and feature requests are very welcome: please open a GitHub issue and I'll do my best to address them.

**I'm not currently accepting pull requests.** This is a personal side project, and I can't commit to the kind of timely, thoughtful code review that contributors deserve. I'd rather be upfront about that than leave patches sitting unreviewed for weeks. If you've found a bug or have an idea, please open an issue and I'll pick it up when I can.

## License

Cinnabar is licensed under the [GNU Affero General Public License, version 3](LICENSE), with an [additional permission](LICENSE-APP-STORE-EXCEPTION.md) for distribution through app stores. The filter language in [`packages/filter`](packages/filter) is under the [MIT License](packages/filter/LICENSE). The package manifests write this as `AGPL-3.0-only AND LicenseRef-Cinnabar-App-Store-Exception`, the `LicenseRef-` being `LICENSE-APP-STORE-EXCEPTION.md`.
