# 088. Values of an old type after a type change, and imports through core's checks

- Status: proposed
- Date: 2026-10-12
- Amends: ADR 087 decision 7 (builds it); ADR 063 (an import goes through core's checks, not only its write path); [PROP-08]–[PROP-10], [EXP-02], [EXP-03]; new [DATA-41], [EXP-09] (numbered when accepted)

## Context

R-51's rest (ADR 087 decision 7, in step 4 by the owner's choice, 2026-10-12): a type change racing a value write, and an import that skips core's checks. *Settled:* both belong to step 4, in this ADR, after ADR 087's units. Everything below that isn't marked settled is proposed.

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

### 1. A value of an old type is finished as the type change would have finished it (proposed)

A repair in `maintenance()`, `repairOldTypeValues` (`packages/core/src/repairs/old-type-values.ts`), finds each task's own value of a live property that doesn't fit the property's type (`literalProblem` against the type and its options; for a multi-select, a `task_prop` value that isn't a list; for any other type, live `task_option` rows) and converts it as the type change converts, through its text form ([PROP-15]):
- the late value's text form is taken without knowing the old type, from its shape: a string as it is (an option id of this property: its label), a number as written, `true`/`false` as yes/no, a list or rows as their labels joined;
- it is read as the property's type (`parseValue`); a select from rows or a list takes its one option, a multi-select from a single option takes it as a list of one;
- if it reads, the value is written in the type's form (rows for a multi-select, [DATA-40]); if not, it is set aside in `orphaned` as a failed conversion is ([PROP-10]), and the lingering rows are deleted.

Deterministic, in id order, signed `repair`, no toast (the person changed the type and the value now shows as the type change showed every other value). Until the pass runs, readers show what the table above shows: the window is one pass after the change arrives, as with duplicate keys (ADR 087 decision 2).

*Alternative:* always set the late value aside (simpler, but loses `5` → `"5"` and `select` → `[select]`, which the step itself would have kept).

### 2. An import goes through core's checks; a file that breaks one is refused (proposed)

Before writing anything, `importData` checks every row the file would write with the checks of the write that makes such a row: a task's fields (`validatePatch`), tags (`normalizeTag`, `tagProblem`), each value against its property in the file or the account (`literalProblem`, a JSON list for a multi-select), property keys (`keyProblem`; duplicates are left to [DATA-39]) and names, option labels, settings (the week start 1–7, inherited fields), views (`checkView`) and sidebar group names. A file with any problem is refused and nothing is imported, as [EXP-08] does for unknown columns; the message names up to three problems ("Task “Plan trip”: status must be open or done; …") and their count. One owner per check: each write's check is exported from where it lives, never copied into import.

*Alternatives:* import the valid rows and skip the others with a report (a merge could then hold a subtask without its parent's row); or import everything and repair afterwards (most rules have no deterministic repair: what should an empty title become?).

### 3. Readers don't change for import-only rules (proposed)

With decision 2, an import can't store a non-JSON value, an out-of-range week start or an empty title, and no sync writer can either, so readers get no new checks for them (CLAUDE.md: no defensive checks for things that can't happen). The values of decision 1 are the exception: sync can store them, so they get the repair.

## Open questions for the owner

1. Decision 1: convert a late value through its text form (proposed), or always set it aside?
2. Decision 2: a file whose tags break [DATA-38] (made before the rule, which the app keeps working): refuse the file, or accept those tags as the app accepts existing ones (shown in Settings → Tags as "contains a space", renamable)? Proposed: accept them, since an older export of one's own data has them; R-51's test "a two-word tag is rejected" would then apply to a *new* two-word tag only, which an import can't tell apart. So the honest choice is between refusing every such file and accepting every such tag.
3. Decision 2: refuse the whole file (proposed), or import what is valid?

## Where this lives

`packages/core/src/repairs/old-type-values.ts` (new, a part of `maintenance()`; the signature `repair-outside-maintenance` names it); `packages/core/src/operations/import.ts` (the checks, called from their owners: `tasks.ts`, `@cinnabar/filter`'s `literalProblem`/`tagProblem`/`keyProblem`, `operations/views.ts`, `operations/settings.ts`); `packages/core/src/properties.ts` (`convertValue` shared by the type change and the repair). All core (§2).

## Sync impact

Decision 1 writes, signed `repair`, values every device computes alike from the same rows; two devices repairing at once write the same values and rows. Decision 2 writes nothing new (a refused file writes nothing).

## Consequences

- A late write after a type change ends as the type change would have left it; readers no longer disagree after one pass.
- An import that worked before may now be refused with reasons (an export edited by hand, or made by a buggy version).
- Tests (when built): a two-replica race per form change (select ↔ multi-select, number → text, text → number) in `tests/sync/`, repaired through `maintenance()`; core tests for the repair's conversion and setting aside; an import test per refused rule, and one that a refused file writes nothing.

## Revisit if

A type change becomes undoable across devices in a way that keeps the old type, or imports from other apps arrive (they would want a mapping step, not a refusal).
