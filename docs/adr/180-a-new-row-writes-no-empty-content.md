# 180. A row this device creates writes no empty content column; its lifecycle columns are always written

- Status: proposed, not built. The owner chose it (2026-10-23, in conversation: "the refined Option A, while still showing an import progress anyway") on the condition of decision 4, and decision 4's measurement fell short (below): back with the owner, the recommendation being not to build it. Details: D47
- Date: 2026-10-23
- Would amend: ADR 157 (`Tx` decides what a write to a new row sends)

## Context

B-52: importing 10,000 tasks takes 7–16 s in the browser, 5.4 s in Node on Evolu, of which 5.0 s is Evolu storing the change: one message per column written, 299,087 values, 140,759 of them null. A new task writes 17 columns, 9 of them null. `Tx.changed` sends every value given for a row that doesn't exist on this device (`!original.existed`); for one that does, only what differs.

Each column is merged on its own, the later write winning (`docs/architecture.md` §4). A null written is a write: it blanks the column on every device where it is the later one. A column not written leaves whatever another device holds. The two differ only when another device already holds the row:
1. **A row with a random id** (a new task): no other device can hold it. No difference.
2. **A row whose id comes from its content** (a tag on a task, a property's value on a task, an option, a setting), created on two devices before they sync: their content columns are never empty when created; their lifecycle columns are: a creation undone on one device (`creation_undone`, `isDeleted`) would outlive the other device's new row if the new row didn't write them back.
3. **An import into an empty device keeping a file's ids**, when another device of the account edited those rows after the export: today the import blanks every column the file has empty, the newer value included; leaving empty content columns out keeps the newer value.

## Decision

1. **A write to a row that doesn't exist on this device sends no null content column.** `Tx.changed`, the one owner of what a write sends: when the row is new here, every value is sent but a null outside `COLUMN_GROUPS`.
2. **The lifecycle columns are always written** when given: the groups of `COLUMN_GROUPS` (`isDeleted`/`deleted_at`/`purged_at`/`creation_undone`, `status`/`completed_at`, `parent_id`/`order_key`), null or not, so a new row clears another device's removal of the same row as before (case 2), and a merge import still brings a removed row back ([EXP-05]).
3. **Case 3 changes on purpose:** an import leaves a column the file has empty to what the account holds; it no longer blanks another device's newer value. No spec rule says otherwise ([EXP-02], [EXP-03]); [EXP-02]'s import into an empty account is the one it affects.
4. **Measured before it is built:** the import of 10,000 tasks, in Node on Evolu and in ADR 178's benchmark. If the browser's time falls by less than a quarter, this ADR goes back to the owner instead of being built.
5. **Tests of the real flow, on two replicas** (`tests/sync/`): case 2 (a tag added offline on one device, the same tag added and undone on the other; the tag shows on both after sync), a merge import bringing back a row removed on another device, and case 3 (the newer value kept). A unit test of `Tx`: a new row's null content columns aren't sent, its lifecycle columns are.

## Measured (2026-10-23, decision 4)

What the rule would leave out (nulls outside `COLUMN_GROUPS`): 29% of the values an import of `seedLarge`'s 10,000 tasks writes, 26% of the hand-written fixture's (tasks 36–37%, property values 17%, tags and options none). The import of 10,000 tasks on Evolu in Node, with those values left out by the script: 5.37 → 4.75 s, **12%** (two runs each, within 0.02 s). Evolu's cost is mostly per row, not per value. Below the quarter decision 4 asks for: a 12% shorter import, and a little on each new row, doesn't pay for a change to what a write sends under sync. Recommended instead: B-49's progress, and a profile of Evolu's cost per row (B-52).

## Sync impact

As above: no value is lost that is lost today, and case 3 keeps one that is lost today. The rules of §4 hold: only what changed is written (a column not given is not a change, a null on a row that doesn't exist here is not one either), lifecycle columns move together.

## Consequences

- Every new row costs fewer writes: the import most, a new task about half.
- B-49's "Importing N tasks…" is still built: the wait shrinks, it doesn't vanish.
