# Changelog of the Cinnabar agent

What changes for a person running the agent, release by release. The agent is released on its own, with its own
version, apart from the Cinnabar app (whose changes are in `docs/CHANGELOG.md`). Format:
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Reminders: a task can be a reminder, for something to be told about rather than done (an appointment, a birthday). `create_task` and `update_task` take its `kind` (`task` or `reminder`), the reads return it, and a reminder is dismissed by completing it, the answers saying "dismissed". Needed once a reminder exists in your account: the agent 0.1.0 refuses to change anything there until it is updated to this version, as it does with any value a newer app writes.
- `get_task` gives each task's address, `cinnabar://task/<id>`, which opens it in the Cinnabar apps on the Mac and the iPhone, for a note or a message to link to the task. Tell the agent your web app's address with `cinnabar-agent web-app set https://…` and it gives the web app's address too (`web-app clear` forgets it; `status` shows it). The tools also tell an assistant how to link a task to a note elsewhere: keep the note's link in a property of type url and find the task by it with `query`.
- `get_task` reads a task's progress, how many of the tasks below it (at every level) are done of all of them, and each listed subtask's; `list_views` says whether each view's parents show their open count or their progress, which `update_view` can change. An agent older than this one refuses to change a view that shows progress.

### Fixed
- A command piped into one that stops reading early, such as `cinnabar-agent status | head -1`, now ends quietly instead of printing Node's error and stack trace (with the exit code a broken pipe gives, as other command-line tools do).

### Changed
- The install guide says that on the Mac a download saved by a browser asks once whether to open "node"; one fetched with `curl` asks nothing.

## [0.1.0] - 2026-12-18

### Added
- The Cinnabar agent: a service on your Mac or a Linux server that lets an AI assistant (Claude Code, Claude Desktop, Hermes, or another client that speaks MCP) read and change your tasks as a device of your account, end to end encrypted like the app.
- Each assistant gets its own token, with a preset of what it may do (Look, Capture, Assistant, Organiser) and an hourly ceiling on how many tasks it changes and how much it adds; past it, the assistant asks you first.
- Every change an assistant makes is signed with its name in the app, and can be taken back for a day with `undo`, by the assistant or by you on the agent's machine.
- `cinnabar-agent connect claude-code` (the Mac and Linux) and `connect claude-desktop` (the Mac) connect an assistant in one command: its token, its secret where the client reads it, and the client's own configuration, checked first, with `--dry-run` to see it all and the commands that undo it. The install now ends by saying what comes next: join, then connect.
- On the Mac, the service is named *Cinnabar Agent* in macOS's notice of a new background item and in Login Items & Extensions (it was named after Node.js): it starts from a small signed app in the program's folder.
- `token add --replace` replaces a token of the same name; `status --json` says, for a script, whether the agent has joined, whether it runs, and its address.
- Once a day the agent asks the project's website whether a newer agent is out, sending nothing of your account; `status` and your assistant then tell you where to get it. It never updates itself. `cinnabar-agent updates off` stops the request.
