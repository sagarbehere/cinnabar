# 089. Bringing a row back clears the "creation undone" mark

- Status: **accepted (by owner, 2026-10-12, in conversation)**
- Date: 2026-10-12
- Amends: ADR 080 decision 7 (who clears the mark); [DATA-37], [EXP-05]

## Context

ADR 080 decision 7 marks a row whose creation was undone (`creation_undone`), so a later merge import treats it as missing and brings it back; it says only redo and that merge clear the mark. A row with a deterministic id can also come back through an ordinary write: a tag added, undone, and added again; a value, an option, a setting, a built-in view. Measured on 2026-10-12: a tag added, undone and added again is live with `creation_undone: 1`, so a later merge import overwrites that live row with the file's, newer or not (guidance log, ADR 087 unit f entry). Seven writes can do it, each an upsert of a deterministic id: `addTagTx`, `setPropertyTx`'s value row, the inherited-flag write of `moveTaskTx`, the type change's value row, `writeOptionRows`, `setSettingTx`, and the built-in views' restore (`restoreBuiltinViews`). Every `Tx.insert` takes a new id, so none brings a row back.

## Decision

Any write that brings a row back (makes it live while it carries the mark) clears the mark: the row is the person's again, and a merge treats it like any other row (the owner, 2026-10-12: "that's the intuitive thing").

The rule lives in one place, not at each write: `Tx` compares every update and upsert with the row as read (ADR 084), and when the write makes a marked row live, `revivalOf(row, values)` (`packages/core/src/lifecycle.ts`, beside `revivedCreation`) adds the cleared mark to it. Redo and the merge keep writing `revivedCreation`, which already clears it.

## Where this lives

`packages/core/src/lifecycle.ts` (the rule), `packages/core/src/tx.ts` (applies it to every write). Core only (§2). Tests: `packages/core/src/tx.test.ts` (a tag, a value and a setting added, undone and written again carry no mark; a write that leaves a row deleted keeps it), `packages/core/src/export.test.ts` (a merge after such a re-add keeps the newer live row).

## Sync impact

The cleared mark is written with the lifecycle columns it belongs with (`COLUMN_GROUPS`), by the device that brings the row back; two devices bringing it back at once both write null.

## Consequences

The mark means only "undone and not brought back"; nothing else changes for undo, redo or import.

## Revisit if

—
