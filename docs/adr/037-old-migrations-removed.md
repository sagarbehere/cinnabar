# 037. The one-time migrations from development builds are removed before Phase 4

- Status: accepted (by owner, 2026-09-30)
- Date: 2026-09-30
- Amends: ADR 019 decision 8, ADR 020 (its migration), ADR 024 (converting `cancelled`). Retires DATA-29, DATA-32, DATA-33 and DATA-34.

## Context

During Phase 3 four data migrations were added, each for data written by an earlier development build: DATA-29 flagged the tasks the old Inbox filter showed (ADR 019), DATA-32 normalised those flags and turned `#someday` into `someday` (ADR 020), DATA-33 turned `cancelled` into `done` on every load and refresh and moved the Logbook to `done` (ADR 024), and DATA-34 turned "Sort subtasks too" off for the seeded Inbox sort. Each also rewrote unedited built-in views.

They have all run on the owner's account (the only account), and its data was moved into the renamed app by export and import on 2026-09-29, after them. They would stay in the code forever, run at every start (DATA-33 also at every refresh), and must be kept working through every later change. Phase 4 turns on sync and adds the agent's replica; carrying them into that would widen what has to be tested there. The owner agreed on 2026-09-30.

## Decision

1. `packages/core/src/migrations.ts` and its calls (at startup, and DATA-33's conversion on every refresh) are removed, with their tests.
2. DATA-29, DATA-32, DATA-33 and DATA-34 are withdrawn; their IDs are not reused.
3. The synced `migration.*` settings already stored stay in the data, unread and harmless.
4. What the migrations produced remains the rule, stated elsewhere: tasks are open or done ([DATA-06]); the Inbox is a flag ([DATA-28]); `someday` is a field ([DATA-30]); the seeded Inbox sort doesn't sort subtasks ([VIEW-11]).

## Consequences

- A file exported before those changes (before 2026-09-29) no longer imports cleanly: a `cancelled` task arrives as it was stored, so no view shows it except by an explicit filter, and old Inbox and Someday data isn't converted. Such a file would have to be imported into a build from before this ADR and exported again. The owner has no such files to import.
- Startup and every refresh do a little less work.

## Revisit if

An old export turns up that must be imported.
