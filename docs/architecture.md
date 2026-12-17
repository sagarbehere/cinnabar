# Architecture

Binding, like the spec. The spec says *what* the app does; this says *where* each thing lives and *how* it is done. Change it in the same commit as code that adds, moves or replaces what it describes. It holds no history: reasons are in the ADRs, past findings in `docs/reviews/`.

## 1. Who owns what

Every concept has one owner, listed in `docs/owners.md` with its entry points and the guard that fails on a second copy. **Before writing code:** find the concept there and in the code, and extend its owner; if it doesn't fit, change the owner in the same commit; a concept with no row gets one. The map is reference, opened when needed, so it can grow with the product without growing what every session reads (ADR 134 decision 9).

## 2. What each layer may contain

Imports are checked by dependency-cruiser; these contracts say what a layer's code may *do*.
- **`packages/filter`:** pure functions over the filter language, values and dates. No I/O, no clock, no other package.
- **`packages/core`:** every rule that decides a value, a membership, an order, or what is written. Data only through the `StorageAdapter` interface; no Evolu system column but `isDeleted` (written only by `lifecycle.ts` and `Tx`). No Vue, Tauri, DOM or Evolu.
- **`packages/storage`:** adapters and the physical schema, and the process lock (one process at a time on a file, ADR 256). No domain rules; Evolu's details stay behind the adapter.
- **`packages/ui/src/logic`:** presentation: text formats, tints, chips, layout, key maps, cursors, timers, focus. Anything that decides a stored value, what a value means, or which choice Enter takes belongs in core. The test: would the agent or the phone, reimplementing it, risk a different answer? A preview of a write calls the function the write uses.
- **Components (`.vue`):** bind props, emit events, run commands; UI state of their own only. Logic beyond a few lines goes to a tested `.ts` module. Behaviour is tested end to end, looks by snapshots.
- **The agent (`apps/agent/src`, ADR 250):** the service: who may call it, its tools' definitions and the layout of their answers, its files and logs, wiring; its install as a service (`install/`: a plan of steps decided from the machine's facts, then done; the installer bundled apart, holding nothing of the agent but its names); the bridge for Claude Desktop (`bridge.ts`), passing messages through unread, never a second server. Everything it reads or writes in the account goes through core's agent runner (reads in its queue; a write as a step, by its tool's name and input, the step itself core's, `agent/steps.ts`: §3); no SQL, no domain decisions, no operation, no `…Tx`.
- **The app (`apps/app/src`):** UI state, wiring, calls into core. No SQL, no domain decisions, no writes but through commands and `maintenance()`, no `document` or `window` in the state. Its `.ts` modules take ui only from `@cinnabar/ui/logic`.
- **Scripts:** an entry point only wires; every rule lives in a tested module beside it.
- **Tests:** behaviour through public APIs (core's reads, `testing.ts`, the UI end to end). They read rows through `storedRows` only for rules about rows themselves (the §4 rules, [DATA-20]–[DATA-25], columns no read exposes; ADR 049), and write a row only as it arrives from elsewhere (`writtenElsewhere`, `storedAs`); end to end through `storedTask`, `syncedChange`. A spec ID named only in a `scripts/` test counts for nothing (`spec:check`): such a rule's test goes in `tests/integration/`. Every spec rule has a unit test at the layer that owns it; an end-to-end test proves the wiring and never stands alone.

## 3. One way per job

| Job | The way | Not |
|---|---|---|
| Change data | a command calling a core operation inside `undoable()`; the agent, a tool's step (`agent/steps.ts`) run by its runner's `step`, given the tool's name and input (`agent/runner.ts`) | a `…Tx` or `storage.mutate` from the app or UI |
| Complete a task | `setStatusesTx` records it (`tx.complete`); the step's end writes it (`writeCompletionsTx`, [DATA-58]); a toast reads `set.completions`; a task created done is no completion (`createTaskTx` writes its row whole) | writing `status: 'done'` or a `completed_at` (`completion-write`); a label closing over an operation's result |
| Change UI state | a store action, or a `ui.*` command | assigning to `store.state` |
| Run work that reads or changes list state | core's serial queue (`serial-queue.ts`; the app's runner wraps it): `enqueue`/`post` at the store's entry points, the target pinned when queued; a key typed ahead replayed in its field through the runner's `within` (ADR 053's amendment) | `queue.then(…)` by hand; `enqueue` inside a job; reading `state.selection`, `state.activeId` or the open view, or calling `now()` outside `runKey` and the entry row, inside a job; selecting synchronously from a click |
| React to data changes | `onChange` → `trackChanges` (core) → `refresh`; a new day; a device's side effect (the reminders' plan) a job a refresh step posts (R-440) | an extra refresh after a command; a repair in `refresh`; a call to the OS awaited in `refresh` or the start (B-145) |
| Report a problem | `problemText`, `afterFault`, `CoreError`; "needs repair" is `viewNeedsRepair`, checked before a query (the open list asks `listNeedsRepair`: a grouping gone alone lists ungrouped) | `catch {}`, a fallback that hides an error, `console.*`, raw error text on screen |
| Handle or show a key | a registry command with `keys`; declared scopes with `bindKeys`; shown through the one formatter (the store's `keyOf`, `KEY_OF`, `useKeyText`), a hint of keys alone asking `useKeyGlyphs` | `@keydown`; a literal glyph; `formatKeys` outside core and `key-hints.ts` |
| Menus, confirmations, pick lists | `ContextMenu`, `ConfirmDialog`/`ConfirmButton`, the combobox | a new hand-rolled one |
| Spec-worded text | a sentence that reports a state: core, beside that state's owner; `plural()`. A control's label that runs a command: the command's title (`CommandButton`). Text several components show: ui `logic/` (`paneText`). Other labels: their component, written once | a state's sentence built in the store or a component; a command's title written again |
| Wait or time | a named constant in `timing.ts` | a number in `setTimeout` or a test wait |
| Style | tokens and shared classes | a literal colour, size, radius, shadow or `z-index` |
| Decide which tasks a view shows | `compileFilter`/`evaluateFilter` and core's view functions | a query or check written in the app |
| Read data in the app | a core function | `storage.query` outside core and storage; naming `inTx` or a `…Tx` in the app or ui (`core-write-in-ui`) |
| Compare text or positions | `ordinal`; (`order_key`, id) | `localeCompare`; creation order |
| Tell whether something changed | a counter or an identity | comparing values that can repeat |

## 4. Rules for every write (sync safety)

Every device writes independently; Evolu merges column by column, the later write winning. *Guard* names what enforces each rule.
1. **Write only the columns that changed.** An editor sends only what the person changed since it opened, never its whole draft. *Guard:* `Tx.changed`; the `Changed<T>` type that only `changedFields`, `rowEditOf` and the agent's `updateViewIfUnchanged` make, `changed-brand`.
   An operation decides each value once, from what it read, and writes it once in a step. *Guard:* `Tx.write` refuses a second, different write (ADR 157); `replan` is `rekeyTwins`' alone.
2. **Never read, change and write back a value two devices could edit independently.** One row per independent value (a setting, a chosen option, a tag). Owner-approved whole values (ADR 084 decision 2): a property's options; a view's filter, settings (layout options, sort, grouping, chips) and drop rules. *Guard:* `tests/integration/json-columns.test.ts` (every JSON column classified: one value per row, an approved whole value, or edited by nothing yet); a setting's value is one scalar (`setSettingTx`'s type).
3. **A rule enforced only by the writer isn't enforced.** Every stored value is read by a reader that tolerates what its check refuses, and an invariant has a deterministic repair in `maintenance()` (lowest id wins, by id, signed `repair`), except over a value this version can't read: its reader's tolerance is the whole of the rule for it (ADR 251). *Guard:* `packages/core/src/stored-readers.test.ts` (every write check has a reader test, or is exempt with a reason: refused values written as another device would, read by everything core reads, never throwing); the import checks ask the readers' own decoders.
4. **Nothing writes synced data at start-up or on refresh**, but repairs. Seeding happens only when this device creates the account (`seedNewAccount`); repairs run in `maintenance()` after the start and after each change, never in the read path, and write only what needs repair (ADR 057). *Guard:* `apps/app/src/state/second-start.test.ts` (a second start of a sound account writes nothing); the agent's, `tests/sync/agent-join.test.ts`.
5. **Identity is an id or a counter**, never a label, a key, a value that can repeat, or a device clock. A time may order rows, with (`order_key`, id) breaking ties. The named exceptions: a deletion's `deleted_at` groups a deleted branch in the Trash, since one transaction writes it to the whole branch (ADR 093); a done copy's id is made from its series and the occurrence's date, so completing that date again rewrites it ([DATA-57], ADR 200 decision 25). *Guard:* the `PropId`/`PropKey` types, `prop-brand`, `property-command-by-key`.
6. **Lifecycle columns move together:** `isDeleted`/`deleted_at`/`purged_at`; `status`/`completed_at`; `parent_id`/`order_key`; a view's `sidebar_group_id`/`order_key` (`moveViewToGroup`; a move within its section or a re-key writes the key alone); and each date group (`do_date`/`do_time`; `due_date`/`due_time`/`due_zone`/`due_at`; likewise `deadline`), a series' `recurrence`/`repeat_done`, a copy's `repeat_of`/`repeat_date`/`copy_of` (ADR 200). *Guard:* `lifecycle-write`, `COLUMN_GROUPS`; a date group, `Tx`'s refusal of a write naming part of one (R-376) and `date-group-write` (its one writer, `dateGroup`).
7. **Positions are (`order_key`, id)**, new keys from `keyBetween`, with a suffix from the row's id, so two devices appending offline don't make twins. *Guard:* `order-key-generation`.
8. **Deterministic ids are permanent** once synced. *Guard:* `ids.test.ts`.
9. **Undo is a write like any other:** it reverts only rows that still hold what the command left, signed by this device. *Guard:* `revert`/`reapply`.
10. **Every write path has a two-replica test** on the sync harness. *Guard:* `tests/sync/operations.test.ts` (every exported operation driven inside `concurrently()`, or exempt with a reason).

## 5. Recipes

- **A command:** spec ID → the core operation, by id, with unit tests → `add({…})` in `packages/core/src/commands/defaults.ts` with `when` for several selected tasks → a control runs it by id → one end-to-end test by keyboard.
- **A setting:** synced (`setSettingTx`, one row per value) or `LocalState`; the default worked out when read; a command to change it; one reader in core.
- **A property type or value format:** the codec (`parseValue`/`formatValue`), `literalProblem`, the field catalogue, the grammar with round-trip tests, the type change's effect on values and views.
- **A screen or pane:** a state module; `Pane.vue`, the shared menus and questions; keys through the registry or a scope; a story; an end-to-end test. On the phone a screen under another stays mounted, hidden (`AppShell.vue`'s `v-show`), where every size reads 0: a size observer there ignores a hidden element (`isDrawn`, `row-height.ts`).
- **A bug:** reproduce it; name its class; sweep every instance; fix all; guard it; a test that fails with the fix reverted.

## 6. Guard rails

What runs and when, and the size limits, are in `docs/process.md` (its checks table). The layout is the formatter's (Prettier, rustfmt; ADR 215): `npm run format`, never by hand. `arch:check` counts every rule per file against `scripts/arch/baseline.json`; a count may only fall. A comment or test title says what the code does and why, for a reader who hasn't seen the docs; it may name the spec ids and ADRs it implements, never review findings, commit hashes, or backlog, question or delegation numbers (`R-`, `B-`, `D`, `Q`, `OQ-`): those are history, kept in git, the ADRs and the backlog (ADR 215; `cinnabar/history-reference`, counted per file, so a comment touched loses its references and keeps its reason; Rust, CSS and Vue templates are the reviewer's).

## 7. Exceptions

A rule may give a worse result in one case. Write the exception where it applies, always with a reason:

| Rule from | Exception |
|---|---|
| An ownership signature | `// arch-exception(<signature id>): <why>` on the line or the line above |
| ESLint | `// eslint-disable-next-line <rule> -- <why>`; a size rule's own limit for one file, at its count: `/* eslint <rule>: <options> -- <why> */` |
| stylelint | `/* stylelint-disable-next-line <rule> -- <why> */` |
| jscpd | `// jscpd:ignore-start -- <why>` … `// jscpd:ignore-end` |
| dependency-cruiser, knip | none: change the code or the rule |

An exception without a reason is a violation; the reviewer must agree with each reason; three exceptions to one rule mean the rule should change. No exceptions to §2 or §4 without the owner.
