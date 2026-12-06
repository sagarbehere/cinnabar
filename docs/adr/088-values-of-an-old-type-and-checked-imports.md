# 088. Values of an old type after a type change, and imports through core's checks

- Status: **accepted (by owner, 2026-10-12, in conversation)**: decisions 1–3 as proposed; the open questions answered below (convert a late value; refuse the whole file; a file's two-word tags are refused like any other problem, since no old data needs keeping) Amended by ADR 251 if accepted (a value of an unknown shape is left).
- Date: 2026-10-12
- Amends: ADR 087 decision 7 (builds it); ADR 063 (an import goes through core's checks, not only its write path); [PROP-08]–[PROP-10], [EXP-02], [EXP-03]; new [DATA-41], [EXP-09] (numbered when accepted)

## Context

R-51's rest (ADR 087 decision 7, in step 4 by the owner's choice, 2026-10-12): a type change racing a value write, and an import that skips core's checks. *Settled:* both belong to step 4, in this ADR, after ADR 087's units. The rest was proposed and accepted by the owner on 2026-10-12.

**Measured first (2026-10-12, at `9639bb1`; scripts in the session's scratchpad, nothing committed).** A type change on device A ran (converting, as the step does) while device B, still holding the old schema, wrote a value through `setPropertyTx`, as its code would. What each reader then did:

| Change | B's late value | `tasks_v` | Chip / text | Filters | Notes |
|---|---|---|---|---|---|
| select → multi-select | an option id | a string, not a list | "A" | `has f` false, `no f` true, `f has_any [A]` true | readers disagree with each other |
| multi-select → select | rows | null | empty | `no f` true | the value is lost silently; the rows linger and come back if the type is changed back |
| multi-select → text | rows | null | empty | `no f` true | the same |
| number → duration | `1.5` | 1.5 | "1.5m" | `f > 1` true | a duration that isn't whole minutes |
| number → text | `5` | 5 (a number) | "5" | `f = "5"` false | shown as a text it doesn't match |
| text → number | `"abc"` | "abc" | "abc" | `f > 1` **true** | SQLite compares text above numbers |
| select → text | an option id | the id | the raw 22-character id | `contains` on the id | unit (e)'s class, for text |
| text → select | `"free words"` | the text | "Unknown option" | none match | already tolerated (ADR 087 unit e) |
| text → date | `"next spring"` | the text | "next spring" | no date filter matches, `has f` true | |
| boolean → text | `true` | 1 | "1" | `contains "true"` false | |
| text → boolean | `"hello"` | false | "no" | `f` false | |

An import (`importData`, ADR 063) writes the file's rows as they are (`Tx.upsertKnown`), so it skips every check core's writes make. Measured by importing an export with one rule broken each time, into an empty account:

| Broken in the file | Imported? | What readers do |
|---|---|---|
| a task with an empty title ([DATA-05]) | yes | a row with no title |
| status `bogus` | yes | matches no status filter (`status = open` finds nothing) |
| `do_date` = `tomorrow` | yes | shown as written; no date filter matches |
| a two-word tag ([DATA-38]) | yes | listed in Settings → Tags (marked "contains a space"), unreachable by `#tag` |
| an uppercase tag ([DATA-08]) | yes | `#work` doesn't match `Work` |
| a number property holding `"abc"` | yes | as text → number above |
| a property value that isn't JSON | yes | **every task query throws "malformed JSON": the list doesn't load** |
| `week_start` = 9 | yes | `weekStart()` returns 9; every "this week" range is computed from it |
| a property with an empty name | yes | an unnamed property |

Keys, cycles, lifecycle mixes, orphans and unknown options are already repaired or tolerated (ADR 086, ADR 087). Sync writers all go through core's checks, so of the rest only the first table can come from sync; the second comes from an import (or a bug).

## Decision

### 1. A value of an old type is finished as the type change would have finished it

A repair in `maintenance()`, `repairOldTypeValues` (`packages/core/src/repairs/old-type-values.ts`), finds each task's own value of a live property that doesn't fit the property's type (`literalProblem` against the type and its options; for a multi-select, a `task_prop` value that isn't a list; for any other type, live `task_option` rows) and converts it as the type change converts, through its text form ([PROP-15]):
- the late value's text form is taken without knowing the old type, from its shape: a string as it is (an option id of this property: its label), a number as written, `true`/`false` as yes/no, a list or rows as their labels joined;
- it is read as the property's type (`parseValue`); a select from rows or a list takes its one option, a multi-select from a single option takes it as a list of one;
- if it reads, the value is written in the type's form (rows for a multi-select, [DATA-40]); if not, it is set aside in `orphaned` as a failed conversion is ([PROP-10]), and the lingering rows are deleted.

Deterministic, in id order, through `repairContext` like every repair (the value rows it writes carry no `updated_by`, so there is nothing to sign), no toast (the person changed the type and the value now shows as the type change showed every other value). Until the pass runs, readers show what the table above shows: the window is one pass after the change arrives, as with duplicate keys (ADR 087 decision 2).

*Corrected while building (2026-10-12), following ADR 087 decision 5:* "doesn't fit" can't be `literalProblem` alone for a select or a multi-select, since that would set aside a value naming an option another device removed, which ADR 087 keeps (shown as "Unknown option", replaced by a pick). So for those types any string fits, except one that is an option's label (a text value written before the change), which becomes that option. And a converted value must itself fit, or it is set aside, so a pass never writes what the next would find again. Built as `repairOldTypeValues` ([DATA-41]).

*Alternative:* always set the late value aside (simpler, but loses `5` → `"5"` and `select` → `[select]`, which the step itself would have kept).

### 2. An import goes through core's checks; a file that breaks one is refused

Before writing anything, `importData` checks every row the file would write with the checks of the write that makes such a row: a task's fields (`validatePatch`), tags (`normalizeTag`, `tagProblem`), each value against its property in the file or the account (`literalProblem`, a JSON list for a multi-select), property keys (`keyProblem`; duplicates are left to [DATA-39]) and names, option labels, settings (the week start 1–7, inherited fields), views (`checkView`) and sidebar group names. A file with any problem is refused and nothing is imported, as [EXP-08] does for unknown columns; the message names up to three problems ("Task “Plan trip”: status must be open or done; …") and their count. One owner per check: each write's check is exported from where it lives, never copied into import.

*Alternatives:* import the valid rows and skip the others with a report (a merge could then hold a subtask without its parent's row); or import everything and repair afterwards (most rules have no deterministic repair: what should an empty title become?).

### 3. Readers don't change for import-only rules

With decision 2, an import can't store a non-JSON value, an out-of-range week start or an empty title, and no sync writer can either, so readers get no new checks for them (CLAUDE.md: no defensive checks for things that can't happen). The values of decision 1 are the exception: sync can store them, so they get the repair.

## The owner's answers (2026-10-12)

1. A late value is converted through its text form (decision 1 as proposed).
2. A tag that breaks [DATA-38] in a file is refused like any other problem: there is no old data to keep (the owner's test data can go), so no exception for tags made before the rule. The app's own exception for such tags goes with the other code kept only for old data, in its own ADR.
3. The whole file is refused (decision 2 as proposed). Importing the valid rows was weighed: the rows that depend on a refused one (its tags, values, subtasks) would have to go too, and the count would not say what was missing.

## Where this lives

`packages/core/src/repairs/old-type-values.ts` (new, a part of `maintenance()`; the signature `repair-outside-maintenance` names it); `packages/core/src/operations/import.ts` (the checks, called from their owners: `tasks.ts`, `@cinnabar/filter`'s `literalProblem`/`tagProblem`/`keyProblem`, `operations/views.ts`, `operations/settings.ts`); `packages/core/src/properties.ts` (`convertValue` shared by the type change and the repair). All core (§2).

## What makes each rule true

Decision 1, built 2026-10-12:
- *A late value is found:* `lateValues` reads each live property's stored values (`task_prop`, and rows left on a type that has none) and keeps those that don't `fits` the type; a multi-select's JSON list is `repairOptionLists`'s (ADR 087 unit f). In `packages/core/src/repairs/old-type-values.ts`.
- *Converted through its text form, else set aside; rows of a type that has none deleted:* `textForm`, `converted` (which also requires the result to fit, so no pass writes what the next would find) and `finish`, which writes through `writeInForm` (`packages/core/src/operations/properties.ts`), the type change's own write: rows for a multi-select, the `task_prop` row otherwise. A late value set aside replaces what the type change set aside on that task: the late write had replaced that value on its own device too, so it is the newer intent ([PROP-10] is kept: nothing is dropped that the person's last write kept); a converted one leaves an earlier set-aside value as it was.
- *Found in the stored forms, not in what a task shows:* `lateValues` reads `task_prop` and the rows itself rather than `storedValues`, because rows hide a `task_prop` value: a select's option written late into a multi-select task that already had rows from the type change would otherwise never be found (review F2 of `a8d3724`, answered with a test).
- *Its cost, measured (10,000 tasks, clean data):* first 23 ms of `maintenance()`'s 41 ms, almost all `loadSchema`; on `loadProperties` 5.4–7.9 ms, `maintenance()` 23 ms. Narrowing the candidates in SQL saved only 2.5 ms more and would have been a second form of `fits`, so it wasn't kept.
- *A select's unknown option stays (ADR 087 decision 5), a label becomes its option:* `fits`.
- *Deterministic, part of `maintenance()`, no toast:* the report's `oldTypeValues`; the signature `repair-outside-maintenance` names it.
- Tests: `packages/core/src/repairs/old-type-values.test.ts` (each form change, setting aside, the unknown option, a second pass finding nothing; also on Evolu), `tests/sync/old-type.test.ts` (the race on two replicas, both repairing at once: the same rows).

Decision 2, built 2026-10-12:
- *Every row through the check of its write, from that check's owner:* each write's check became a function that returns the problem, which the write throws and the import collects: `taskFieldProblem`, `storedTagProblem`, `valueProblem` (`packages/core/src/tasks.ts`), `propertyDefProblem` (`operations/properties.ts`, with `propertyTypeProblem` and the new `PROPERTY_TYPES` in `packages/filter/src/fields.ts`), `viewShapeProblem` and `groupNameProblem` (`operations/views.ts`), `settingProblem` (`operations/settings.ts`); `importProblems` (`packages/core/src/operations/import-checks.ts`) asks them of every live row, and of every task row (the Trash comes back too), and checks that every stored JSON column parses.
- *A file with any problem writes nothing:* `importData` asks before its first write and throws `refusalText` (the count, the first three, "Nothing was imported.").
- *Corrected while building, following accepted decisions:* a view is checked for its name and layout only, not `viewProblems`: a view that refers to something gone is kept and shown as needing repair ([PROP-18]), so the account's own export may hold one; and a select's or multi-select's string naming no option goes through (ADR 087 decision 5). Two properties with one key go through too ([DATA-39] repairs them).
- *Found while building, the same class:* `createProperty` checked neither the name nor the type (the agent could make a property of a type no reader knows); it now asks `propertyDefProblem`, and the type change `propertyTypeProblem`.
- Tests: `packages/core/src/operations/import-checks.test.ts` (each refused rule names its row and imports nothing; a task in the Trash; what readers tolerate; the message; creation's checks).

## Sync impact

Decision 1 writes, signed `repair`, values every device computes alike from the same rows; two devices repairing at once write the same values and rows. Decision 2 writes nothing new (a refused file writes nothing).

## Consequences

- A late write after a type change ends as the type change would have left it; readers no longer disagree after one pass.
- An import that worked before may now be refused with reasons (an export edited by hand, or made by a buggy version).
- Tests (when built): a two-replica race per form change (select ↔ multi-select, number → text, text → number) in `tests/sync/`, repaired through `maintenance()`; core tests for the repair's conversion and setting aside; an import test per refused rule, and one that a refused file writes nothing.

## Revisit if

A type change becomes undoable across devices in a way that keeps the old type, or imports from other apps arrive (they would want a mapping step, not a refusal).
