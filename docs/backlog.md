# Backlog

The one place for work that is known and not yet done (ADR 134 decision 5): deferred review findings, guards to build, and the owner's deferred features. A `review-deferred:` line names its entry here. An entry leaves only with the commit that does it (named in that commit's message). The periodic review reads this file first.

Format: `- **B-nn** what — why it matters (source: finding or commit).`

## Guards to build (ADR 134 decision 8, in order)


## Deferred features (the owner's)

- **B-27** Deleting an account's data from the relay (ADR 137 decisions 8 and 10; ADR 152, proposed, five open points): before a release to everyone, perhaps only once someone asks; first check whether Evolu has shipped [evoluhq/evolu#656](https://github.com/evoluhq/evolu/issues/656). Until then a tester's data is deleted by hand on request (ADR 152 decision 1) (the owner, 2026-10-19).
- **B-05** Export encryption, documented format, save dialog (ADR 043, proposed; three open points to settle first).
- **B-06** Floating "New task" button: revisit with the phone work (Phase 5); the rejected placements are in `docs/archive/progress-2026-10.md`.
- **B-07** A small local AI model for typed input (OQ-18): after Phase 4.
- **B-08** Mutation sampling (ADR 042 mechanism F): break core logic on purpose to check the tests catch it. After Phase 4.
- **B-09** Faster large seed: `seedLarge` writes one transaction per task (ADR 081 decision 7).

## For the open-source release

- **B-12** A container image for the relay beside the systemd service: the same `relay.ts`, `settings.ts` and lockfile; a pinned `node:24` base, `better-sqlite3`'s packaged binary (13+, no build step), a non-root user, a data volume, the settings as environment, the port published on `127.0.0.1` only or kept on the proxy's network (an amendment to ADR 135; the owner, 2026-10-17).
- **B-13** A paid hosted relay, if the owner wants one: `relayGate`'s `isOwnerAllowed` (async) and `isOwnerWithinQuota` ask a subscription service (owner id → subscription → paid until) instead of the settings file; subscribing from the app hands it the owner id, sync codes optional (ADR 137 decisions 1, 4); it closes an owner's open connections when the subscription ends; owners are pseudonymous ids, data stays end-to-end encrypted (raised by the owner, 2026-10-17; nothing to build yet).

## Carried notes

- **B-24** A budget for the app running in a browser or on the phone (idle CPU, the heap over time), in Phase 5, where an idle app's cost shows in the phone's battery (ADR 156; the owner's yes first, rule 11). Measured once (2026-10-19, Chromium, the built app): JS heap after loading 5.5 MB (production build, a new account), 7.5 MB (the fixture) and 11.2 MB (10,000 tasks; both development builds, an upper bound); idle CPU 0.02–0.03% of one core, sync off or reconnecting to an unreachable relay; the heap over four rounds of 300 view switches and 100 pane openings 7.5 → 9.9 → 10.7 → 10.5 → 11.4 MB (warm-up, then flat within noise: a slow creep, if any, to watch over a longer run). The owner's Firefox tab: 95 MB for the whole process, CPU at most 0.24%. Nothing to fix now (the owner, 2026-10-19).
- **B-23** The page's theme colour (the browser's bar, the iPhone's status bar) follows the system's colour scheme, not the theme chosen in the app (Settings → General, `packages/ui/src/logic/theme.ts`): with the system light and the app dark, the bar is light. Set the `theme-color` from the chosen theme where the theme is applied, when it first matters on the phone (review F2 of f2b6012).
- **B-22** An account opened on an empty database (a device that joined, before its first sync; the webview's data cleared while the Keychain kept the phrase, ADR 140 decision 4) has no built-in views until they sync, if ever. Show the views as they arrive, and say meanwhile that this account's data comes from its relay (or that there is none).
- **B-21** Joining another account ([UI-23], ADR 140 decision 3) leaves the replaced account's database on disk, unreachable, since Evolu's `deleteDatabase` is a stub (8.23). Once Evolu implements it, the join deletes the replaced database after the joined account's phrase is kept.
- **B-20** `stored-readers.test.ts` holds the values a named `…Problem` check guards; values checked only by a type (a view's `chips`, `hierarchy_mode`, `icon`, `color`; a property's `show_as_chip`, `inherited`) have no entry, though their readers are tolerant today. Derive the entries from `SCHEMA`'s columns, so every stored value has one (review F8 of 1da3e94).
- **B-19** `changedFields` and `rowEditOf` decide what a save writes but live in `packages/ui/src/logic` (ADR 138 decisions 2 and 5 put them there, beside their editors), against §2's rule that a decision on a stored value is core's. Move them to core when a second client (the phone's own editor, the agent) needs them, and `changed-brand`'s allowed files with them (review F3 of d9aa0e5).
- **B-17** A change too big to sync ([SYNC-02], over 640,000 bytes) is refused with its own class since R-141, `ChangeTooBigError` (`packages/storage/src/adapter.ts`, naming the table and the row), but the app still words it as "Couldn’t finish “…”" and an import holding one is refused without naming the task. Give it words in the spec for the note field and the import, and map the class to them, when it first matters (review F2 of b9d7e14).
- **B-29** A synced change that lands while start-up runs, after `startAccount`'s repairs and before it subscribes the change signal (ADR 159), is shown by the first refresh but repaired only after the next change: `maintenance` runs only in the change job. Before ADR 159 the window was the same. Fix: run `maintenance` once more after subscribing, if the count moved, or subscribe before the repairs and drop start's own writes from the count; a store test with a change timed in that window (review F6 of `54de762`).
- **B-28** The lints without type-aware rules (`npm run lint`, the pre-commit's `eslint {staged_files}`, `ARCH_FAST=1`) report the two reasoned `no-floating-promises` disables in `packages/storage/src/evolu/node.ts` (`:92`, `:104`) as unused directives; the type-aware lint, which they are for, needs them. Warnings only, but every `verify:fast` that re-lints the file prints them, and a staged edit of `node.ts` would show them too. Let those lints leave unused-directive reports for type-aware-only rules (`TYPE_AWARE_ONLY`) to the full run, with a test; lesson 15 (found 2026-10-20, after the full run of ba4b89b refreshed the coverage map).
- **B-14** The agent's guard (`scripts/review/guard.mjs`) refuses any `git config core.hooksPath …`, also one that sets another repository's own hooks (the Mycelium vault's `_meta/hooks`, 2026-10-18): it should refuse only turning this repo's hooks off. Lesson 8; a test for both forms.
- **B-10** `docs:check`'s path rule skips an ADR whose Status says "partly superseded by" (ADRs 019, 027) as well as fully superseded ones; decide whether that is meant and pin it with a test (review of `1c71cc1`).
