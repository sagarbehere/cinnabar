# 069. Property keys: reserved names, a key the app now uses, and renames inside raw SQL

- Status: accepted (by owner, 2026-10-01, in conversation: Q4, Q5, N6 and N7 of `docs/reviews/2026-10-01-decisions.md`, each as recommended or as decided there; recorded here before the code, ADR 046); amended by ADR 127
- Date: 2026-10-11
- Amends: [DATA-26], [PROP-06], [PROP-08], [PROP-09], [PROP-11], [PROP-12], [FILT-18]; adds [PROP-22] and [PROP-24]. ADR 035 (times of day) must keep its new column names inside the prefixes reserved here (decision 1).

## Context

A custom property is a column of `tasks_v`, named by its key. Today `isValidPropertyKey` checks `RESERVED_NAMES` (`packages/filter/src/fields.ts`), a hand-made list that misses real columns (`deleted_at`, `purged_at`, `open_descendant_count`) and lists one that isn't (`is_deleted`). `tasksViewColumns` is a second hand-made list. A property keyed `deleted_at` is invisible, and its filter matches nothing (R-06, probed in the review). ADR 035 will add columns and the keyword `now`. Separately, a rename rewrites every reference to a key except inside raw `sql:"…"` (Q5), the delete dialog misses raw-SQL uses, a new property can silently revive old views (N6), and a type change can change what raw SQL means without a word (N7).

## Decision

1. **The key rule** ([DATA-26], Q4). A property key matches `[a-z][a-z0-9_]*` ([DATA-11]), and:
   - does not contain `__` (reserved for columns the app derives from a key: `__own`, `__from`, `__rank` and any later one);
   - is not a `tasks_v` column, a field core adds to task rows (`open_descendant_count`), or a filter keyword, `now` included (ADR 035);
   - does not start with `do_`, `due_` or `deadline_` (reserved for ADR 035's columns, whose names that ADR leaves open).
2. **One catalogue of `tasks_v`'s built-in columns** in `packages/filter/src/fields.ts`, built on the field catalogue (R-01). The reserved names and the columns raw SQL may name ([FILT-18]) are derived from it.
3. **A key that breaks the rule anyway** (today's data, a def from sync or an import) is found when core loads the schema. Then ([PROP-22]):
   - its column is left out of `tasks_v`; its stored values are untouched;
   - Settings → Properties still lists it, with "The app now uses this key; give it a new one", and the existing rename ([PROP-05], [PROP-06]);
   - views that use it need repair ([PROP-12]).

   Nothing is renamed automatically (a start-up write is R-45's problem).
4. **A rename rewrites raw SQL too** ([PROP-06], Q5). Every column name in a view's `sql` fragments that equals the old key, or the old key plus a derived suffix (`__rank`, `__own`, `__from`), ignoring case, becomes the new key with the same suffix and quoting. Single-quoted strings are never touched. The rewritten fragment is checked again; if it fails, the whole rename fails and nothing changes ([PROP-07]). *Refinements found while building, accepted by the owner 2026-10-11 in conversation:* (a) the check refuses the rename only when the rewrite breaks a fragment that passed before, so one view already needing repair can't block every rename of that key (later removed, by the owner, 2026-10-11: no input could reach the refusal once the rewrite and the validator shared one name walker, and CLAUDE.md rule 4 rules out checks for what can't happen; [PROP-07] no longer mentions it); (b) a bare name that becomes an SQL keyword (a key `like`) is written quoted, since SQLite would read it as the keyword; (c) a bare SQL keyword in a fragment (`LIKE`) is never taken for the column of a key spelled the same.
5. **"Which views use this property" includes raw SQL** ([PROP-11]): the delete dialog lists views that name the key or a derived column inside `sql:"…"`; after a delete they need repair, as now.
6. **A key that existing views already use** ([PROP-24], N6): when renaming a property onto a key that views reference (raw SQL included), the step says so before saving; a new property's key is chosen so that no view uses it, so creating never revives views (the owner, 2026-10-11, with the UI as described: "Rename anyway" and Cancel). The message: "3 views use `estimate` and will start using this property", with their names. Views whose filter doesn't fit the new type still need repair. A key arriving by sync is not announced.
7. **A type change lists views that use the key in raw SQL** ([PROP-08], [PROP-09], N7): "These views use `priority` in raw SQL and may need checking: …". Nothing is changed. No warning when the stored form doesn't change (text ↔ long_text, number ↔ duration); select ↔ multi_select does change it, so it warns.

### What makes each rule true

- Decision 1: `keyProblem(key)` in `packages/filter/src/fields.ts` (with `isValidPropertyKey` = no problem), used by create and rename (`packages/core/src/tasks.ts`, `properties.ts`); tested in `packages/filter/src/fields.test.ts` ([DATA-26]: every catalogue column, `open_descendant_count`, every keyword, `now`, `a__b`, `due_time` refused; ordinary keys accepted).
- Decision 2: `TASKS_V_COLUMNS` in `fields.ts`; `RESERVED_NAMES` and `tasksViewColumns` derived from it. A core integration test on both adapters (`packages/core/src/tasks-view.test.ts`, run on Evolu by `test:evolu`) checks that the real projection's columns equal the catalogue plus the property-derived columns, so a column added without listing it fails.
- Decision 3: `loadSchema` (`packages/core/src/query.ts`) splits the defs by `keyProblem`: only valid ones reach `tasksViewCtes` and the filter's context, so a view using a flagged key fails `viewProblems` and needs repair; the flagged ones are kept as `Schema.flagged` for Settings. Tested in `packages/core/src/properties.test.ts`: a def keyed `deleted_at` written directly (as sync would) is left out of `tasks_v`, reported, its views need repair, and renaming the key clears both. The Settings message: an E2E test in `tests/e2e/settings.spec.ts`.
- Decisions 4, 5, 7 and the raw-SQL part of 6: one scanner, `scanSql` in `packages/filter` (R-08), which `checkReadOnlySql` also uses, so the rewrite and the validator can't disagree; `sqlNames`, `sqlNamesKey` and `renameSqlKey` on top of it (core's `viewUsesKey` and `sqlFragments` in `packages/core/src/view-fields.ts`); tested in `packages/filter/src/sql.test.ts` (the review's corpus: `estimate > 30 AND "Estimate" < 90 AND priority__rank <= 1` rewritten, `title LIKE '%estimate%'` untouched). The rename, usage and warnings in `packages/core/src/properties.ts`, tested in `properties.test.ts` ([PROP-06], [PROP-07] rollback, [PROP-11], [PROP-24], [PROP-08]/[PROP-09] warnings).

## Where this lives

`docs/architecture.md` §1: "`tasks_v` columns, reserved names, valid property keys" (`packages/filter/src/fields.ts`: `TASKS_V_COLUMNS`, `keyProblem`); "Scanning and quoting SQL" (`scanSql`, R-08). Spec: `docs/spec/data-model.md` [DATA-26]; `docs/spec/properties.md` [PROP-06], [PROP-08], [PROP-09], [PROP-11], [PROP-12], [PROP-22], [PROP-24]; `docs/spec/filters.md` [FILT-18].

Built in two units: R-06 (decisions 1–3), then R-08 with Q5, N6, N7 (decisions 4–7).

## Sync impact

A rename writes the def and the views it rewrites, in one transaction, as now. Views' filters are last-writer-wins (Q27): an edit to the same view's filter on another device at the same moment can bring the old key back, and the view then needs repair, as a normal condition would. Flagging writes nothing.

## Consequences

- A key can't collide with a column now or with ADR 035's coming ones; one that does anyway is visible and fixable with a rename.
- A rename keeps every view working, raw SQL included.
- ADR 035 names its columns inside the reserved prefixes and links back here.

## Revisit if

ADR 035 needs a column name outside the reserved prefixes, or raw SQL grows a syntax the scanner can't read.
