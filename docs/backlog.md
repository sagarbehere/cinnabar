# Backlog

The one place for work that is known and not yet done (ADR 134 decision 5): deferred review findings, guards to build, and the owner's deferred features. A `review-deferred:` line names its entry here. An entry leaves only with the commit that does it (named in that commit's message). The periodic review reads this file first.

Format: `- **B-nn** what — why it matters (source: finding or commit).`

## Guards to build (ADR 134 decision 8, in order)

- **B-03** An allowlist test over storage's `SCHEMA`: every JSON or list column is either one row per value or on the owner-approved whole-value list (a property's options; a view's filter, sort, grouping, chips, drop rules) — §4 rule 2 (R-50).
- **B-04** Tolerant readers per stored value: a registry test that each write check (`…Problem`) names its reader, and a property test that the reader turns refused values into "unset" or "needs repair" without throwing — lesson 6 (R-111, R-116).
- **B-11** Two-replica tests for the operations `tests/sync/operations.test.ts` lists as not yet covered (`createTask`, `createView`, `createSidebarGroup`, `editTaskInRow`, `setPProperty`, `importData`, `reopenTasks`, `dropTasks`, `moveAmongSiblings`, `setWeekStart`, `setViewPinned`, `resetView`, `restoreBuiltinViews`, `pinTaskAsView`) — §4 rule 10; each leaves the exempt list with its test.

## Deferred features (the owner's)

- **B-05** Export encryption, documented format, save dialog (ADR 043, proposed; three open points to settle first).
- **B-06** Floating "New task" button: revisit with the phone work (Phase 5); the rejected placements are in `docs/archive/progress-2026-10.md`.
- **B-07** A small local AI model for typed input (OQ-18): after Phase 4.
- **B-08** Mutation sampling (ADR 042 mechanism F): break core logic on purpose to check the tests catch it. After Phase 4.
- **B-09** Faster large seed: `seedLarge` writes one transaction per task (ADR 081 decision 7).

## For the open-source release

- **B-12** A container image for the relay beside the systemd service: the same `relay.ts`, `settings.ts` and lockfile; a pinned `node:24` base, `better-sqlite3`'s packaged binary (13+, no build step), a non-root user, a data volume, the settings as environment, the port published on `127.0.0.1` only or kept on the proxy's network (an amendment to ADR 135; the owner, 2026-10-17).
- **B-13** A paid hosted relay, if the owner wants one: `relayGate`'s `isOwnerAllowed` (async) and `isOwnerWithinQuota` ask a subscription service (owner id → subscription → paid until) instead of the settings file; subscribing from the app hands it the owner id, sync codes optional (ADR 137 decisions 1, 4); it closes an owner's open connections when the subscription ends; owners are pseudonymous ids, data stays end-to-end encrypted (raised by the owner, 2026-10-17; nothing to build yet).

## Carried notes

- **B-19** `changedFields` and `rowEditOf` decide what a save writes but live in `packages/ui/src/logic` (ADR 138 decisions 2 and 5 put them there, beside their editors), against §2's rule that a decision on a stored value is core's. Move them to core when a second client (the phone's own editor, the agent) needs them, and `changed-brand`'s allowed files with them (review F3 of d9aa0e5).
- **B-18** Evolu's `createOwnerWebSocketTransport` appends `?ownerId=` to the relay URL as it is, and the relay reads the id with `split('=')[1]`, so a relay URL that already has a query or an `=` is refused. When the relay becomes a setting ([SYNC-19], Phase 4 item 2), its reader refuses such a URL with a reason (review F2 of c0fa99a).
- **B-17** A change too big to sync ([SYNC-02], over 640,000 bytes) is refused with a plain `Error`, so a pasted note that large shows only "Couldn’t finish “…”" and an import holding one is refused without naming the task. Give it its own error class beside `UnknownColumnError` (`packages/storage/src/adapter.ts`), and words in the spec for the note field and the import, when it first matters (review F2 of b9d7e14).
- **B-16** Since `@evolu/web` 3.4 (8.14), Evolu calls `navigator.storage.persist()` after a browser's first local change, which in Firefox asks the person for permission (Chrome and Safari decide silently; the Mac app's webview never asks). Decide what the web app does: spec the prompt (when it appears, what it says about lasting storage, [UI-73]'s volatile banner beside it), or pass `requestPersistentStorage` to ask at a better moment, e.g. when sync is turned on. Before the web app ships at `app.cinnabar.app` (Phase 4 item 4) (review F5 of a74dca1).
- **B-15** Through the Cloudflare tunnel, most of the relay's refusals (401 for an owner not listed, 400 without an id) reach the client as 502 (2026-10-18: 28 of 41, also spaced 3 s apart; directly on the VPS always 401, and the tunnel logs nothing). Evolu's `respondAndDestroy` (`@evolu/nodejs` Relay.js, unchanged in 4.3.4) writes a bare status line and destroys the socket, with no `Content-Length` or `Connection: close`. Admitted owners upgrade normally and aren't affected, but ADR 137's status can't tell "refused" from "relay down" until fixed. Fix in our relay entry (answer refusals properly before Evolu's handler) and propose it to Evolu; a test through a real tunnel or `cloudflared` locally. Before Phase 4's status dot (ADR 137 decision 6).
- **B-14** The agent's guard (`scripts/review/guard.mjs`) refuses any `git config core.hooksPath …`, also one that sets another repository's own hooks (the Mycelium vault's `_meta/hooks`, 2026-10-18): it should refuse only turning this repo's hooks off. Lesson 8; a test for both forms.
- **B-10** `docs:check`'s path rule skips an ADR whose Status says "partly superseded by" (ADRs 019, 027) as well as fully superseded ones; decide whether that is meant and pin it with a test (review of `1c71cc1`).
