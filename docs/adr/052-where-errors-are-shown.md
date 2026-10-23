# 052. Where errors are shown: a screen only without a database, a banner for storage faults, `report()` for the rest

- Status: accepted (decisions 1–4 by owner, 2026-10-01, in conversation: Q14 of `docs/reviews/2026-10-01-decisions.md`; decisions 5–7 by owner, 2026-10-02, in conversation); amended 2026-10-20 (Q72, R-141: the adapter rejects a failed write); amended 2026-10-22 (B-31: which errors are faults; accepted (by owner's delegation, 2026-10-20), D29).; amended by ADR 177 (the queue's watchdog is gone: only storage reports a storage fault)
- Date: 2026-10-02

## Context

The app handles errors five ways (R-24 of `docs/reviews/2026-10-01-architecture-review.md`):
- every command error becomes a toast with its raw message (`store.ts`), so an SQL or programmer error reaches the user verbatim;
- three hand-written catches rethrow to a form;
- silent fallbacks (`.catch(() => new Set())`), one of which is how [PROP-18] "needs repair" works, so a real query error looks like a view needing repair;
- `console.warn` only;
- any storage error replaces the whole window with "Storage error: {raw JSON}" (`App.vue`).

The last one also hides a bug: Evolu clears `OtherBuildRunningError` when the other version closes, but `openEvoluWeb` forwards only non-null errors (`packages/storage/src/evolu/web.ts`), so a short wait locks the app until restart (bug 5 of the decisions file).

## Decision

Settled by Q14 (accepted):

1. **The app is replaced only when there is no database to use:**
   - opening failed;
   - the data needs a newer version (`UnsupportedDbVersionError`): "Your data needs a newer version of Cinnabar.";
   - another version has it open (`OtherBuildRunningError`): "Another version of Cinnabar has this data open. Close it to continue." This screen goes away by itself when the error clears, so the storage layer forwards the clearing too.
2. **Any other storage error at runtime shows a banner** at the top of the window, until the app restarts: "Something went wrong saving your data. Recent changes may not be saved. Quit and reopen Cinnabar." The list stays visible and usable. The raw error goes to the console only. The banner is the one already used for "This window can't store data permanently", and both get a spec ID: **[UI-73]**.
3. **Errors from commands go through one `report(error, { where })`** in the app. A `CoreError` becomes a toast, or a field error where a form asked for it. Anything else becomes a plain toast saying the action didn't finish; the raw error goes to the console.
4. **Sync errors** (decrypt, protocol, relay quota) belong to the sidebar's sync status ([UI-03]) and are designed with Phase 4.

Accepted on 2026-10-02 (details the decisions file didn't settle):

5. **The plain toast's words:** "Couldn't finish “<command title>”." The command title is the registry's, so it reads like the menus. It doesn't claim that nothing changed: the adapters check every op before writing any (the contract suite, `packages/storage/src/contract.test.ts`), but an error after the write started (a later step of the command, or Evolu failing midway) can't be ruled out, and Undo shows what did change.
6. **Which storage errors are which:** the storage adapter classifies them (`fatal: 'needs-newer-version' | 'other-version-open' | 'cannot-open'`, or `runtime`), so the app never reads Evolu's error types (R-17). A cleared error is forwarded as `null` for the kind it cleared.
7. **"Needs repair" is a check, not a catch** ([PROP-18]): a view's filter is checked before it is queried (core's `viewNeedsRepair`, which the sidebar already uses for [PROP-12]), and a query that still throws goes to `report()`. A swallowed query error no longer passes for "needs repair".


### Amended (2026-10-20, Q72; R-141, by owner)

Who settles a failed write: the adapter. Evolu drops a write's completion callback when it can't store it, so `mutate` and `localState.set` would never settle; the Evolu adapter keeps its pending writes. Evolu's error store takes errors of every kind (a sync's, another tab's), so an error there sends a read through Evolu's queue, answered after every write issued before it; the writes from before the error still waiting then are rejected with `StorageWriteError` (`packages/storage/src/adapter.ts`). While Evolu refuses the database it answers nothing more, so every write is rejected at once. The app shows it as the runtime banner ([UI-73]): the command ends at once, with no toast, no error under a form's field and no undo step, since the write may or may not have been stored. The queue's watchdog stays for a hang the adapter can't see. A change too big to sync is refused before anything is written with its own class, `ChangeTooBigError` (B-17).

### Amended (2026-10-22, B-31; accepted (by owner's delegation, 2026-10-20), D29)

Which of Evolu's errors are storage faults. Its error store holds the latest error of any origin: this tab's database refused or a write it couldn't store, but also, as an `UnknownError`, any build's console error broadcast to every tab (a received sync change SQLite couldn't store, another tab's failure). So the store alone doesn't say whose an error is, and forwarding all of it showed the banner for sync problems, against [UI-73].
1. **A fault is** one of the three errors with no database to use (the screens), its clearing, or a refusal of this window's database while it runs (`runtime`, the banner): what Evolu's sync state says of this database (`refusalOf`), forwarded once per refusal. A write this window couldn't store is the banner's already: the adapter rejects it (`StorageWriteError`, above), and the store reports that rejection.
2. **Every other error in the store** (an `UnknownError`, a refusal's copy included) goes to `onError`, given with `onFault` as one pair (`faults`, so a caller that hears faults can't drop the rest; a caller that passes neither, a test, leaves them to Evolu's own console), which the app writes to the console (`logRaw`) and the sync harness counts as a failure, so it is never dropped.
3. **A rejected write names the latest error** in the store when its barrier is answered, not the one that started the barrier, which can be an earlier, unrelated one. The latest is usually the write's own, but an unrelated error that came after it can be named instead: the cause is for the console only.

## Where this lives

- `report()`: the app (`apps/app/src/errors.ts`, `problemText` and `problemReporter`, with unit tests; planned as a module of its own, report.ts, and built in errors.ts), the "Reporting errors" row of `docs/architecture.md` §1.
  - **As built (2026-10-02, R-24):** `report()` became two pure functions in `apps/app/src/errors.ts`, with unit tests: `problemText(error, command, log)` (what a failed command says, for a toast or a field; the raw error to `log`) and `afterFault(problems, fault)` (the screen or the banner). The store's `problemOf` and `listProblem` call the first; `App.vue` the second. The decisions above are unchanged; only the module's name and shape differ.
  - **Accepted 2026-10-02 (owner, in conversation):** the wording for a database that couldn't be opened, which decision 1 didn't give: "<app name> couldn't open your data." and the reason ([UI-73]).
- The error classification: `packages/storage` (the adapter), so Evolu's details stay behind it (§2).
- The fatal screen and the banner: `App.vue`, from state the store sets (no `document` in store state).
- The texts that [UI-73] defines: core, next to the other spec'd wording (§1, "Wording a spec ID defines").

## Sync impact

None. It writes nothing.

## Consequences

- A storage fault no longer hides the user's tasks; a wait for another version recovers by itself.
- A programmer error shows as "Couldn't finish …" instead of raw text; the details are in the console.
- R-21's queue (ADR 053) reports through `report()`, so a write that fails or never completes is reported, never silent.
- Tests: the adapter forwards an error and then `null`; each error kind maps to a screen, the banner or a toast; E2E [UI-73] with a dev hook that raises a storage error (the list stays, the banner shows), and one that raises and clears "another version" (the screen shows, then goes).

## Revisit if

Users keep working after the banner and lose data anyway; then a read-only mode (Q14's option 4) is worth designing.
