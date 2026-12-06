# Product

A personal todo app with the calm feel of Things 3 and the power of a database.

## Summary

- **Offline-first, local-first.** Every device holds the full dataset in SQLite and works without a network.
- **Platforms:** the web app (ADR 147); a native macOS app (Tauri 2); a native iPhone and iPad app (Tauri 2, ADR 207), which replaced the iPhone PWA (ADR 016) as the main way on iOS; Linux and Windows desktop apps later; Android later or never.
- **Sync** through a self-hosted relay that only ever sees ciphertext.
- **Multi-user** means separate users, each with their own data. No shared lists.
- **An AI agent (any MCP client, such as Hermes or Claude Code, on a machine the person runs; ADR 196, ADR 250)** manages tasks through an MCP server, as a device of the account: read, CRUD, run views, create views, within limits the person sets per connection.
- **Keyboard-first.** Everything is doable without a mouse.

## Rollout order (owner's decision)

1. **macOS, local-only**, until it works well.
2. The **Linux VPS**: the relay. The agent came after the iPhone, as Phase 8 (ADR 199), on the VPS and the Mac (ADR 196).
3. **iPhone**, first as a PWA installed from Safari (ADR 016), now as a native app (ADR 207).

Windows and Android come later or never; the web app is live (ADR 147). Don't build for later targets early, but don't make choices that block them. That's why the Phase 0 spike still checks the iPhone PWA and headless Node.

## Naming

- Display name: **Cinnabar** (chosen 2026-09-28; the working name was CM Todo). It appears in exactly one place: `APP_DISPLAY_NAME` in `packages/core/src/app-info.ts`, which `tauri.conf.json` `productName` and window titles read at build time.
- **Permanent** (renamed once, before sync, ADR 029): bundle identifier `com.codemastery.cinnabar` (decides macOS/iOS data and keychain locations and App Store identity), storage/database name `cinnabar`, export format `cinnabar-export` (import also accepts the earlier `codemastery-todos-export`).
- Named after the app (ADR 027): MCP server name `cinnabar`, agent system user `cinnabar-agent` (on Linux). Permanent too once the agent ships (Phase 8, ADR 199).
- Repo `cinnabar` (was `cm-todo`), packages `@cinnabar/*` (were `@cmtodo/*`); renamed 2026-09-28.

## Principles (tie-breakers)

1. **One concept per job.** Filter = which tasks. View = filter + presentation. Task = the only unit of work; "projects" are tasks with children.
2. **Nothing magic, nothing hidden.** Every view shows its filter. Every drop shows what changed, with Undo.
3. **Core logic outside the UI.** The UI renders and dispatches commands. All rules live in `packages/core` and are unit-tested.
4. **Boring storage.** SQLite. Plain columns and one JSON column for custom properties. No derived data is ever synced.
5. **Calm UI.** Whitespace, a serif display face, few colors. Density is not a goal.

## Non-goals for v1

- Shared or collaborative lists, permissions, or teams.
- Board and Calendar layouts (the data model supports them; only List ships in v1).
- Attachments, rich-text notes (plain text or Markdown only), time tracking.
- Import from other apps. JSON export/import of our own format **is** in scope.

## Open decisions

| # | Decision | State |
|---|---|---|
| 1 | iOS distribution cost (Apple Developer Program US$99/yr vs weekly re-sign vs PWA) | **Decided:** PWA, no developer account (ADR 016, OQ-07) |
| 2 | macOS code signing | Unsigned (Gatekeeper override on first launch) until decision 1 |
| 3 | Week start | **Monday — confirmed by owner** |
| 4 | Completing a parent with open children | **Complete all subtasks by default — confirmed** |
| 5 | Inbox definition | **`open & inbox & no do & no tags & !someday`, where `inbox` is an explicit field inherited down a branch; Someday likewise — confirmed (ADR 019, ADR 020; supersedes `no parent & no do & no tags`; the built-in view's filter is [views.md](spec/views.md)'s seed table)** |
| 6 | License | **AGPL-3.0 for the app, with an App Store exception (ADR 197), MIT for `packages/filter` — confirmed** |
| 7 | Per-property merge (`props` JSON vs `task_prop` table) | **Decided:** `task_prop` table (ADR 014, OQ-09) |
