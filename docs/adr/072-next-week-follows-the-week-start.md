# 072. "Next week" follows the week start

- Status: accepted (by owner: Q3 and N5 on 2026-10-01, in conversation, as recorded in `docs/reviews/2026-10-01-decisions.md`; the completion list inserting the words "next week" on 2026-10-11, in conversation)
- Date: 2026-10-11
- Amends: [CMD-21], [CMD-43], [UI-47], ADR 022 (the pickers' shortcuts), ADR 040 decision 4 (the date list)

## Context

"Next week" has three meanings today (Q3, N5). The date pickers' Next week item and the entry row's completion item both read the words `next monday`. The filter's `next_week` starts on the week-start setting ([DATA-27]). Typed "next week" goes to chrono, which gives today + 7. With weeks starting on Sunday, on Saturday 3 Oct the item sets Monday 5 Oct, `do in next_week` starts on Sunday 4 Oct, and typed "next week" gives Saturday 10 Oct.

## Decision

1. **One meaning** (Q3). "Next week" is the first day of next week by the week-start setting, everywhere: the date pickers' item, the completion list's item, typed text, and the filter's `next_week`.
2. **Typed text** (N5). Typed "next week" gives the first day of next week. Typed "last week" gives the first day of last week. "next month" and every other phrase ("tomorrow", "day after tomorrow", "fri", "next fri", "oct 5", "in 3 days") keep their current reading. The words "next week" and "last week" must be the whole date phrase, after the filler words [CMD-21] allows ("due next week" is the due date).
3. **The completion list** (2026-10-11). Its Next week item inserts `next week `, which reads back as that date by decision 2. Q3's distance-based words aren't needed.
4. **One function.** `startOfNextWeek(today, weekStart)` in `filter`'s dates module. `resolveRelRange('next_week')`, the date reader, the pickers' item and the completion item all use it. The date reader takes the week start as an argument, with no default, so no caller can fall back to Monday unseen.

### What makes each rule true

- Decisions 1, 3 and 4: `startOfNextWeek` in `packages/filter/src/dates.ts`, used by `resolveRelRange`. The pickers' item (`apps/app/src/store.ts`) and the completion item's date (`packages/ui/src/logic/quick-entry.ts`) call it. No `next monday` is left in product code (checked by search in the review).
- Decision 2: the date reader in `packages/core/src/dates.ts` (`weekDate`) replaces chrono's date when the text chrono read starts with "next week" or "last week", after the all-or-nothing check of [CMD-21], so fillers and a time work as for every other phrase ("next weekend" isn't matched). `parseDateInput`, `parseDatePhrase`, `QuickEntryContext` and the components that read quick entry take `weekStart` (`DEFAULT_WEEK_START` in `filter` where no setting is loaded yet).
- Tests:
  - `packages/core/src/dates.test.ts`: over all 7 × 7 combinations of today and week start, typed "next week" equals `resolveRelRange('next_week')[0]` and `startOfNextWeek`; "last week" equals the start of `this_week` minus 7 days; "due next week" in `parseQuickEntry` gives the same due date; "tomorrow", "next fri" and "next month" are unchanged.
  - `packages/ui/src/logic/quick-entry.test.ts`: over the same 49 combinations, the Next week item's date equals `startOfNextWeek`, and its inserted words read back through `parseQuickEntry` to that date.
  - `tests/e2e/date-picker.spec.ts`: with the fixture's `?today=` (a Sunday) and a Sunday week start, "Next week" in the do-date picker sets the next Sunday, and typed "next week" suggests the same day.

## Where this lives

`docs/architecture.md` §1, "Date arithmetic, relative ranges, week start" (`packages/filter/src/dates.ts`) and "Reading typed dates" (`packages/core/src/dates.ts`).

## Sync impact

None. Stored dates and filters don't change; only which date the words give.

## Consequences

- Nothing changes for Monday-start users except typed "next week" and "last week", which now give Monday instead of today ± 7.
- The filter has no `last_week`, and none is added.

## Revisit if

Someone wants "next week" to mean a week from today, or "next month" to follow the same rule (the first of next month).
