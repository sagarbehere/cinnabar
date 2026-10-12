# 090. No code kept only for data or files from older versions

- Status: **accepted (by owner, 2026-10-12, in conversation)**: every removal in the table, nothing kept; question 1, the repair's time; question 2, the owner deletes the app's data folder; question 3, nothing to keep
- Date: 2026-10-12
- Amends: ADR 038 ([DATA-38]'s "a tag made before this rule keeps working"); ADR 033 and ADR 087 decision 4 (the "Deleted earlier" rows); ADR 084 decision 5 (the old inherited-fields map); ADR 087 decision 6 (the move of JSON lists); ADR 031 (`this_week` retired); ADR 063 and [EXP-02] (older export formats, files without `created_at`); [DATA-31], [DATA-37], [DATA-38], [DATA-40], [UI-63], [UI-65], [VIEW-02]

## Context

There are no users and the owner's data is test data that can be thrown away (the owner, 2026-10-12). Several readers and repairs exist only so data or files from an older version keep working. Each costs code, tests and a rule that every later change must respect. Removing them is safe only for data that no longer exists, so the owner's database has to start again from an empty account once this is built (see decision 2).

## Decision

### 1. What goes

| Kept today for | Where | After |
|---|---|---|
| Tags made before tags were one word ([DATA-38]) | `addTagTx`'s `tagExists` exception (`packages/core/src/tasks.ts`), the comment in `packages/ui/src/logic/tags.ts`, Settings → Tags' "contains a space" marking ([UI-65]), its story | every tag is one word; a two-word tag is refused everywhere, as an import already refuses it (ADR 088) |
| Tasks deleted before the Trash had times ("Deleted earlier", [UI-63]) | `formatDeletedAt`'s "Deleted earlier", the Trash's ordering of such rows, `lifecycleMixed`'s exception for them (ADR 087 decision 4), `trashed(null)`'s null | every task in the Trash has a `deleted_at`; a row in the Trash without one is a mix, settled by the lifecycle repair (with the time the repair runs, answer 1) |
| The inherited-fields map from before one row per field ([DATA-31], ADR 084 decision 5) | `OLD_INHERITED_MAP` in `packages/core/src/settings.ts` | only the per-field rows are read |
| Multi-select values stored as a JSON list ([DATA-40], ADR 087 unit f) | `repairOptionLists` (`repairs/option-lists.ts`), the list fallback in `optionList` (`tasks-view.ts`) and in `storedValues` | a list in a multi-select's `task_prop` row is just a value in the wrong form: `repairOldTypeValues` ([DATA-41]) converts it like any other, so one repair instead of two |
| The built-in view "This week", retired in ADR 031 ([VIEW-02]) | `RETIRED_BUILTINS`, `retireOldBuiltinViews` and its report field | nothing; a later retirement brings the mechanism back with its own ADR |
| Export files from before the rename (`codemastery-todos-export`) | `LEGACY_EXPORT_FORMATS` (`app-info.ts`) | only this app's format is read |
| Export files from before `created_at` ([DATA-35]) | the fallback to the storage's creation time in `importedValues` | a task row without `created_at` is a problem the import names ([EXP-09]) |

*Found while building (2026-10-12), the same kind:* `tasks_v.created_at` fell back to the storage's own `createdAt` for tasks made before [DATA-35]'s column; it reads the column only now. And a task row without `created_at` is a problem an import names ([EXP-09]), the other half of the export item above.

### 2. The owner's database starts again

Once this is built, the owner deletes the app's local data on the Mac and starts from a new, empty account (the app then writes the built-in views as for any new account, ADR 083). The ADR's tests use only data the current version writes. The owner deletes the app's data folder (answer 2).

### 3. What stays, and why

- Flagged property keys ([PROP-22]): a later version may reserve a name that an existing key uses, so the reader that keeps such a property out of `tasks_v` serves future versions, not only old data.
- The lifecycle-mix repair (ADR 082, ADR 087 decision 4, less its exception above): partial writes from two devices can still produce a mix.
- Every sync repair of ADR 086–088: they serve concurrent edits, not old versions.

## The owner's answers (2026-10-12)

1. A task row in the Trash without `deleted_at` is settled with the time the repair runs.
2. The owner deletes the Mac app's data (`~/Library/WebKit/com.codemastery.cinnabar` and `~/Library/Caches/com.codemastery.cinnabar`, with the app quit) once this is built; no new code.
3. Nothing in the table is kept.

## Where this lives

The files named in the table; spec text in `docs/spec/data-model.md` ([DATA-31], [DATA-37], [DATA-38], [DATA-40], [EXP-02]), `docs/spec/ui.md` ([UI-63], [UI-65]) and `docs/spec/views.md` ([VIEW-02]); each amended ADR gets a back-link. Tests for the removed behaviour are deleted or changed to the new rule (R-42: a removed behaviour must not live on in a test).

## Sync impact

None new: no write changes, only readers and repairs of old forms go. The lifecycle repair settles one more kind of row (decision 1), signed `repair`. Its time is the repairing device's clock (answer 1), so two devices settling the same row at once write different times; last-writer-wins converges on one, but the repair is not computed alike on every device as ADR 087's are (review note F1 of `23f0145`). Such a row can only come from a bug, so the owner's simpler choice stands; if it ever matters, the storage's own change time of the row (the same on every device) would make it deterministic.

## Consequences

Less code and fewer rules; data from before this version can't be opened (none exists that matters). Phase 4's first synced data is written entirely by this version.

## Revisit if

There are users with data to keep: then each future format change needs its move, as ADR 087 decision 6 did.
