# Changelog of the Cinnabar agent

What changes for a person running the agent, release by release. The agent is released on its own, with its own
version, apart from the Cinnabar app (whose changes are in `docs/CHANGELOG.md`). Format:
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - unreleased

### Added
- The Cinnabar agent: a service on your Mac or a Linux server that lets an AI assistant (Claude Code, Claude Desktop, Hermes, or another client that speaks MCP) read and change your tasks as a device of your account, end to end encrypted like the app.
- Each assistant gets its own token, with a preset of what it may do (Look, Capture, Assistant, Organiser) and an hourly ceiling on how many tasks it changes and how much it adds; past it, the assistant asks you first.
- Every change an assistant makes is signed with its name in the app, and can be taken back for a day with `undo`, by the assistant or by you on the agent's machine.
- Once a day the agent asks the project's website whether a newer agent is out, sending nothing of your account; `status` and your assistant then tell you where to get it. It never updates itself. `cinnabar-agent updates off` stops the request.
