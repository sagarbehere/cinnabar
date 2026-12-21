# Scoped review: ce6bd67..ab0d319f

Reviewed up to: `ab0d319`

- **The sweep** (ADR 186 decision 4): the author ran `npm run perf:sweep` alone, on `9a1ef7f` (the range's last product commit), desktop and phone, at a load of about 5. **Passed**, 26.9 min. No command went over its limits. `task.toggleKind` left the excused list (`tests/perf/sweep.spec.ts:51-65`) along with the command.
- **The arch baseline:** 3720 → 3712 (−8). `done-copy.ts` −3, `testing.ts` −3 and `ui/logic/editor.ts` −2. No file's count rose.
- **The backlog:** B-282 left with ADR 263 (`27fb716`), as decision 1's supersession says. B-283 was opened in the range (`01846d5`) and is still open, rightly. No entry was closed without its commit.
- **The 2026-12-19 review's findings:** R-735–R-740 are all marked fixed, and ADR 263's plan settled what stays of each (its table "What stays"). What stays holds:
  - `BLANK_READ` holds only `status`, and `TaskRow` still requires `status` (R-735's guard).
  - `FIXED_COLUMNS` has one entry. Plan R8 and decision 1 say why.
  - `done-copy-read.ts` and its signature are unchanged.
  - `NotLive` and `NOT_LIVE_WORDS` are D220's.
  - `KIND_WORDS`, `isDismissed` and `kind-words-by-hand` were removed, since they existed for a kind.
  - None of these fixes is half done.

**What the range touches:**
- **Reminders retired** (ADR 263): the column, its readers and writers, the filter field, the words, `B`, the panes' Kind rows, the bell, the agent's `kind`, the spec IDs and the step form.
- **One rule for a column this version doesn't know** ([DATA-23], [EXP-08]): `STORAGE_FACTS.isKnown`, `copiedValues` and `newerColumns`, applied by the done copy, the import and the test support.
- **The `refusal-by-key` signature** ([AGENT-27]).
- **The ⌥C "Not copied" toast** test ([CMD-64]).
- **The runbook:** the account move and the release resuming.

**What held:**
- **The plan's sweep A–F, rerun in bash at HEAD:**
  - **A:** what remains is other meanings only. These are `countOf` in `chrome.ts`, `ceiling.ts` and `repeat-plan.ts`; `kindOf` in `wake-log.ts` and `wake-summary.ts`; and `BESIDE_A_LINE`, which now holds only where the task goes.
  - **B:** what remains is the two notification counts (`job-measure.ts:136`, `wake-log.ts:149`) and `tests/sync/withdrawn-column.test.ts`.
  - **C, D and E:** 0.
  - **F:** what remains is `creating-help.ts:112` and `HelpText.vue` (a text piece's own `kind`) and the withdrawn-column test.
  - The spec's withdrawn IDs are unbracketed lines (`data-model.md:74`, `ui.md:108`, `commands.md:98`, `filters.md:121`).
  - The bell, `.reminder` and the dismissed styles are gone from `tokens.css`, `app.css`, the Rust and the Swift.
  - The orphaned snapshots (`checkbox-…-2`, `detailpane-…-2`, `taskrow-…-12`) were deleted. Each story's variant count matches its snapshots.
  - Both changelogs and the agent's README name no reminder kind.
- **The unknown-column rule: every path that carries a whole row:**
  - **A done copy** goes through `copiedValues` for the task row and for its tags, values and options (`done-copy.ts:113`, `:155`). Subtask copies go through the same `copyRow`.
  - **The import:** `newerColumns` refuses the whole file before any check (`operations/import.ts:169`), and `copiedValues` writes each row (`:152`).
  - **The test support** (`doneCopyStored`, `testing.ts:417`) follows the same rule.
  - `writableValues` is now private to `tables.ts`, so no new caller can skip the rule.
  - **Undo** writes back only the columns a step wrote (`undo-rows.ts:97`). `unchanged` compares only those (`:58-64`), so a stored row's unknown column never reaches a write.
  - **Redo** writes `after`, which came through the rule.
  - **Maintenance** writes nothing on such a database (`withdrawn-column.test.ts`).
  - **The readers** don't see the column:
    - `tasks_v` projects named columns only (`tasks-view.ts:396-409`);
    - `taskAsRead` and `liveTaskStates` read named fields;
    - the agent counts the column as newer data (`newerDataOf`), as decision 4 says.
  - **Both adapters** take `isKnown` from the same `STORAGE_FACTS` (`evolu/adapter.ts:149`, `sqlite-adapter.ts:139`), and `checkMutation` asks the same `isKnownColumn` (`schema.ts:169`).
- **`refusal-by-key`:**
  - No `'kind' in` test for a refusal remains in core's agent, the agent app or the chaos kit.
  - The remaining `kind === 'refused'` tests are typed discriminants on unions whose every member has a `kind` (`runner.ts:268`, `:379`, `control.ts`, `write-tool.ts`, `undo.ts`).
  - `arch.test.ts` pins each form in each scope.

## Findings

#### R-741 [DATA-23] says nothing reads a column this version doesn't know, but the export reads it and writes it into the file
- **Severity:** minor.
- **Evidence:**
  - `docs/spec/data-model.md:154` ([DATA-23]) says of such a column "nothing reads it". It lists only the done copy and the import as whole-row paths.
  - `exportData` (`packages/core/src/export.ts:33-43`) reads `SELECT *` and keeps every column but the storage's local ones. So an export from a database that holds `task.kind` carries it: null in most rows, `'reminder'` in a reminder's.
  - `tests/sync/withdrawn-column.test.ts:104-107` asserts exactly that. So the behaviour is tested, but no spec ID states it.
  - [EXP-01] (`data-model.md:180`) says only "all synced tables".
  - The plan chose this on purpose ("The export stays as it is", design review change 2), and it decides what a 2960 device's file does on import. So it is behaviour that needs a spec line.
  - B-283 (the export format, generated from the schema) will document a file that can hold columns the schema doesn't name.
- **Canonical:**
  - [DATA-23]: "nothing but an export reads it". The export writes every column the database holds, so a newer build's data travels in the file, and an import applies the rule.
  - [EXP-01]: the same, one clause.
- **Migrate:**
  - Edit the two spec lines.
  - Name the ID in `withdrawn-column.test.ts`'s title, or in an `export.test.ts` case on the stand-in column.
  - Note it in B-283's entry, so the generated format says a file may hold columns this version doesn't describe.
- **Guard:** `spec:check`, once a test names the export clause by ID.
- **Status:** fixed: [DATA-23] and [EXP-01] say the export carries such a column (the commit after this report)

#### R-742 Small items (one batch)
- **Severity:** minor.
- **(a) A residue of the kind in a test.**
  - `apps/app/src/state/held.test.ts:16` still builds `{ id: 'water', status: 'done', kind: 'task' } as unknown as DecodedTask`.
  - R-735's fix (`1260029`) added the `kind`. The plan lists `held.test.ts` among the files whose `kind` rows go (plan lines 23 and 127), but the removal missed it.
  - The `as unknown as` cast hid it from the type checker, which the plan used as its instrument. Sweeps A–F can't see it either, since they look for named symbols, quoted words and IDs, not a bare `kind: 'task'` on a task.
  - **Fix:** drop `kind: 'task'`.
  - **Guard:** none worth adding: a one-off left behind a cast. The reviewer's rerun of the plan's sweep could add `-P "status: '(open|done)'.*kind: '"` for a removal like this one.
- **(b) "Which columns this version knows" is written twice in `packages/storage/src/schema.ts`.**
  - The range added `isKnownColumn` (`:38-39`: `SYNCED_SYSTEM` plus `SCHEMA[table]`).
  - `newerDataOf` (`:249-250`, `:267`) still keeps its own `own = ['id', 'isDeleted', …managed]` and `c in known(t)`. That is the same rule, plus the managed columns and unknown tables.
  - The two agree today. But a new system column added to `SYNCED_SYSTEM` alone would make the agent count it as newer data while the app writes it.
  - **Canonical:** `newerDataOf` filters `!STORAGE_COLUMNS.managed.includes(c) && !(t in SCHEMA && isKnownColumn(t as TableName, c))`, and `SYNCED_SYSTEM` is its one list.
  - **Guard:** the existing `isKnown` test in `storage.test.ts:46-57` can assert that `newerDataOf` names no column `isKnown` accepts, on a database built from `SCHEMA` plus the stand-in.
- **(c) The refusals tell the user to update in the one case [DATA-23] names where no update exists.**
  - [DATA-23] names "a build's with `task.kind`" as a column this version may meet. For it there is no newer version to install, yet every refusal says to update:
    - the done copy (`tables.ts:80`): "…from a newer version… Update the app, then try again.";
    - the import (`export.ts:97-99`): "This file was exported by a newer version… Update the app…";
    - the agent (`gate.ts:28`, [AGENT-21]): "Update me: this account has data from a newer Cinnabar.".
  - The done copy's words also say "This task" for a step over many tasks (a bulk Complete, a drop into a view whose rules mark done). The step is refused whole without naming which task.
  - The owner is already being asked about the done copy's words (`docs/progress.md:32`). This is a fact to add to that question, not a separate change: the owner's case reaches it only on his iPhone between its update and the account move, and only for the one reminder. So it is minor.
  - **Canonical:** whatever the owner settles, once, for all three refusals. Its word owner is `export.ts`'s `newerVersion`, beside which the done copy's sentence could live, rather than inline in `tables.ts`.
- **Status:** (a) fixed (held.test.ts, the commit after this report); (b) B-284; (c) joins the owner's pending question on the refusal words (docs/progress.md, *Waiting on the owner*)
