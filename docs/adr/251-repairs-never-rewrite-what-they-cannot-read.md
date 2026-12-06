# 251. Repairs never rewrite a value this version can't read

- Status: **accepted (by owner, 2026-12-06, in conversation: "Accepted")**, after the plain explanation of the problem, the proposal, its trade-offs (damaged values no longer cleaned up by themselves; it protects only once older apps have updated) and the recommendation
- Date: 2026-12-06
- Amends: ADR 250 decision 11 (its "repairs skip them", replaced, as its *Amendment 2* item 4 says); ADR 113 (an unknown status is no longer repaired); ADR 088 (an old type's value is converted or set aside only when it reads as a known form); ADR 200 decision 6 (the instants' repair fills only a missing instant); `docs/architecture.md` §4 rule 3 (an exception)

## Context

Every device runs the repairs (`maintenance()`) after each change it hears, signed `repair`, so all devices write the same value (ADR 087). Some repairs rewrite a value because this version can't read it:
- `repairs/statuses.ts` writes `open`, `completed_at` cleared, over any status but `open` and `done` ([DATA-06], ADR 113).
- `repairs/instants.ts` fills in a fixed time's instant that is missing **or unreadable** ([DATA-50]).
- `repairs/old-type-values.ts` converts a property value that doesn't fit its property's type, or sets it aside in `orphaned` ([DATA-41], [PROP-10]), whatever its shape.

A newer version that adds a status, an instant's form or a value's form writes something this version can't read. As things stand, the first older device to hear it "repairs" it back, on every device, and the newer version's data is lost. An older app can't tell a newer value from a damaged one: both are unreadable to it (unit 4's plan review, B1). Phase 8 makes this sharper: the agent updates on its own schedule, and decision 11 gates an agent against data newer than itself; the apps need the matching rule the other way round.

The other repairs rewrite only what they read: `keys.ts` (two properties with one key), `orphans.ts` (a parent that doesn't exist), `cycles.ts` (a parent loop), `lifecycle-mixes.ts` (lifecycle columns that disagree, the state decided by `isDeleted`, which every version reads).

## Decision

1. **The principle, on every device:** a repair rewrites only values this version reads and knows to be inconsistent: a known form in the wrong place, or readable columns that disagree. A value its readers can't read, newer or damaged, is never rewritten or set aside; readers keep tolerating it, as §4 rule 3 already requires.
2. **Statuses:** the repair is removed. A status other than `open` and `done` keeps reading as `open` everywhere and is never written over; the person completing or reopening the task writes a known one. [DATA-06] amended.
3. **Instants:** the repair fills in only an instant that is missing (`NULL`), from a date, time and zone this device knows. An instant that is there and doesn't read is left, and reads as no time, as today. [DATA-50] amended.
4. **Old types' values:** the repair converts or sets aside only a value whose shape is one this version knows (a string, a number, a yes/no, a list of option ids, a date with a time in [PROP-27]'s form and no other key: its writer rebuilds it without one), as the type change would have. A value of any other shape is left as it is and reads as no value of its own. [DATA-41] and [PROP-10] amended.
5. **§4 rule 3 gains its exception:** "an invariant has a deterministic repair in `maintenance()`, except over a value this version can't read: its reader's tolerance is the whole of the rule for it (ADR 251)."
6. **A newer form is shaped to be unknown, never malformed:** a later version that adds a stored form (a status, a value's shape, an instant's) gives it a shape older readers can't mistake for a known one in the wrong place (a new word, a new JSON shape), since a known form in the wrong place is still repaired. The reviewer's write item (`docs/reviews/commit-review.md` item 4) already flags a stored form older apps can't read; it now also asks this.

## Where this lives

Core only: `packages/core/src/repairs/` (`statuses.ts` and its test deleted, its entry in `maintenance.ts`'s `REPAIRS` and the report's shape removed; `instants.ts`'s query; `old-type-values.ts`'s `fits`/`converted` given a "known shape" check from the readers' own decoders). The readers already tolerate each value (`stored-readers.test.ts`: statuses, date groups, property values); sub-unit 4c-2's plan checks each.

Tests naming the IDs, and what happens to each: [DATA-06] `repairs/statuses.test.ts` (deleted), `tests/sync/status.test.ts` (the repair's case becomes "an unknown status survives a second device", read as open), `apps/app/src/state/start-order.test.ts` (its repair case, changed), `status.test.ts`, `tasks.test.ts`, `tasks-view.test.ts` (readers: unchanged); [DATA-50] `repairs/instants.test.ts` (an unreadable instant left), `tests/sync/date-groups.test.ts` (checked); [DATA-41], [PROP-10] `repairs/old-type-values.test.ts` (an unknown shape left), `tests/sync/old-type.test.ts` (checked), the rest unchanged. `git grep -n "repairStatuses\|statuses:"` for the report's other readers (the diagnostic log's repair lines, the toast).

## As built (2026-12-07, Phase 8 sub-unit 4c-2)

As decided, and: a scalar property's reader (`storedScalarValue`, `tasks-view.ts`) takes only a scalar JSON value, so a value of another shape on a text, number, select or yes/no property reads as no value of its own, as decision 4 says (before, a repair hid it); `knownValueShape` takes a date with a time only whole (its date, time and zone), so the agent's gate refuses to write over a partial one too; the instants' repair fills only a group whose own instant is `NULL`; a task with an unknown status keeps its `completed_at` as stored (the owner, 2026-12-07). Imports keep accepting an unreadable instant (the owner, 2026-12-07; whether such a task should say it needs attention is OQ-36).

## Sync impact

Repairs write less: never over a value one device can't read. Two versions side by side no longer fight over a newer value; a damaged value stays as it is until a person edits it, read the same way (as open, as no time, as no value) on every device. It protects only once the older apps in the field have this rule (ADR 240 decision 4): versions before it still repair as today.

## Consequences

- A newer version (or the agent, ADR 250) can add a status or a value's form without older devices undoing it, provided decision 6's shape.
- A damaged value is no longer cleaned up by itself; it reads as before and the person's edit replaces it.
- One repair and its test go; `maintenance()`'s report loses a kind.

## Revisit if

A damaged value of one of these kinds turns up in the field and confuses a person, or a newer form can't be given decision 6's shape.
