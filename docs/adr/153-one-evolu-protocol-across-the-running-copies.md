# 153. One Evolu protocol across the running relay and apps

- Status: **accepted (by owner, 2026-10-19, in conversation)**: B-26; of three (a `/version` the deploy warns on; the same but refusing a mismatch; the upgrade procedure alone), the first
- Date: 2026-10-19

## Context

The repo keeps the relay's `@evolu/common` at the app's ([SYNC-10]'s test), but the relay, the web app and the Mac app are deployed separately, and soon testers' apps update on their own schedule. Evolu's protocol has a version (`protocolVersion`, 1 since `@evolu/common` 8.0) at the start of every message; nothing negotiates it. A relay of another version answers with only its own, and the client stops syncing that owner through it: "Update needed" ([UI-76]), nothing lost, edits kept until both match. Evolu's relay answers `GET /health` and gives every other plain request 426.

## Decision

1. **The relay says what it speaks:** `GET` (or `HEAD`) `/version` answers `{"protocol":1,"evolu":"8.23.2"}`: Evolu's `protocolVersion`, and the `@evolu/common` the relay pins. It is answered before Evolu's handler, beside the refusals (`infra/relay/refusals.ts`), never cached ([SYNC-23]).
2. **`deploy:web` checks it before building**, with the relay's address on the command line (`--relay https://sync.<domain>`, or its `wss://` form): a different protocol prints a warning that the deployed web app won't sync with that relay until both match, and the deploy goes on (the backlog's "warn": a protocol change is deployed on purpose, relay and apps one after the other); a different Evolu version alone prints a note; a relay that doesn't answer prints that it wasn't checked. Without `--relay` it says it didn't check. No relay is named in the repo's code: the owner's command is in `docs/runbooks.md`.
3. **The upgrade procedure** (`infra/relay/README.md`): read Evolu's changelog from the current version; without a protocol change, the relay and the apps are updated in any order; with one, the relay and both apps are updated together, the relay first, and `deploy:web` shows the relay's version.

## Where this lives

- The relay's answer: `infra/relay/refusals.ts` (the one place that answers before Evolu's handler) and `infra/relay/version.ts` (what it says); `stage.sh` ships the new file.
- The deploy's check: `scripts/lib/deploy-web.ts` (tested), called by `scripts/deploy-web.ts`.

## Sync impact

None: nothing is written; the relay answers one more read-only request.

## Consequences

Anyone can read which Evolu version a relay runs, which the open-source repo says anyway. The Mac app isn't checked: it is built and installed by hand, and the procedure covers it.

## Revisit if

Evolu negotiates versions itself, or a relay must hide its version.
