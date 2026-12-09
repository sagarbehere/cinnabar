# Cinnabar

**Everything to do. Nothing to give up.**

Cinnabar is a local-first, open-source todo app with end-to-end encrypted sync that is self-hostable.

- **Your data lives on your device.** Every device holds all your data and works offline; nothing to sign up for.
- **Custom task properties.** Text, numbers, durations, dates, yes/no, selects and more, on any task.
- **Deeply nestable subtasks**, with dates, repeats and reminders.
- **Powerful filtering and views.** A filter language, saved views, grouping and sorting, and rules for tasks dropped into a view.
- **Keyboard-first.** Everything can be done without a mouse, and on the phone by touch.
- **End-to-end encrypted sync**, off until you turn it on: your devices exchange changes through a relay that only ever sees encrypted data. You can run the open-source relay yourself.
- **No lock-in.** Export everything to one file of plain JSON at any time.
- **Mac, iPhone and iPad apps, and a web app** for any browser.
- **An agent for AI assistants** (`apps/agent`): a service on a Mac or a Linux server that lets an assistant such as Claude read and change your tasks as one more device of your account, within the limits you give it, every change signed and undoable. Released on its own (`agent-v…` releases); how to install it is in [its README](apps/agent/README.md).

More, and the apps themselves, at **[cinnabar.app](https://cinnabar.app)**.

## Contributing

Bug reports and feature requests are very welcome: please open a GitHub issue and I'll do my best to address them.

**I'm not currently accepting pull requests.** This is a personal side project, and I can't commit to the kind of timely, thoughtful code review that contributors deserve. I'd rather be upfront about that than leave patches sitting unreviewed for weeks. If you've found a bug or have an idea, please open an issue and I'll pick it up when I can.

## License

Cinnabar is licensed under the [GNU Affero General Public License, version 3](LICENSE), with an [additional permission](LICENSE-APP-STORE-EXCEPTION.md) for distribution through app stores. The filter language in [`packages/filter`](packages/filter) is under the [MIT License](packages/filter/LICENSE). The package manifests write this as `AGPL-3.0-only AND LicenseRef-Cinnabar-App-Store-Exception`, the `LicenseRef-` being `LICENSE-APP-STORE-EXCEPTION.md`.
