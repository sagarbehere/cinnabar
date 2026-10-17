# 124. Readers tolerate what they can't use: settings, sorts, order keys, option colours

- Status: **accepted (by owner, 2026-10-16, in conversation)**: the owner's answers to Q42, Q44, Q45 and Q47 in `docs/reviews/2026-10-16-decisions.md`, each the recommendation. Built: decision 1 (R-111, 2026-10-16), decision 2 (R-116, 2026-10-17), decision 3 (R-72, 2026-10-17). Decision 4 is built with R-66, where the review's order of work places them.
- Date: 2026-10-16
- Amends: ADR 074's pattern (a tolerant reader for what another version stores) extended to settings, sorts, order keys and option colours; [DATA-27], [DATA-31] (decision 1); [TREE-05], [EXP-09] (decision 2); [VIEW-11] (decision 3); [PROP-02] (decision 4)

## Context

Every write of a synced value is checked, but some readers trust what is stored. Sync, an import or a newer version can store a value this version can't use. The 2026-10-16 review found four such readers: settings (R-111: `getSetting` parsed with no guard, so a week start of 9 shifted every "this week" range and malformed JSON made `loadSchema` throw), order keys (R-116), view sorts (R-72) and option colours (R-66). Views, properties and statuses already have a tolerant reader plus a repair or a "needs repair" mark (`groupingOf`, `statusOf` with `repairStatuses`, `Schema.flagged`).

## Decision

1. **A setting this version can't use reads as its default; the row is left (Q42 (a)).** `settings.ts` owns each setting's key (`WEEK_START_SETTING`, `P_PROPERTY_SETTING`, `inheritedKey`), its default and its check (`settingProblem`, moved from `operations/settings.ts`). Every reader goes through `readSetting` (and `inheritedFields` through the same check): a value that doesn't parse, or that `settingProblem` refuses, reads as never set, so the reader's default applies, and a warning names the key. Nothing rewrites the row, so a newer version's choice survives, and the next write of that setting replaces it.
2. **An order key that doesn't read (Q44 (a)).** The import refuses a key the ordering library can't read, and readers treat such a key as missing; no repair re-keys it.
3. **A view sort this version can't read (Q45 (a)).** It reads as manual, and the view editor says it needs repair, like [VIEW-18]'s grouping.
4. **The colours a select option may have (Q47 (a)).** A synced-data rule: listed in filter, checked by core when an option is written or imported; an unknown colour reads as muted.

## Where this lives

- Decision 1: `packages/core/src/settings.ts` (`readSetting`, `settingProblem`, `WEEK_START_SETTING`); writers in `operations/settings.ts` and the import's checks (`operations/import-checks.ts`) call the same `settingProblem`. Tests: `packages/core/src/settings.test.ts`.

## Sync impact

Readers only: no new writes, no repair. Two devices may read different week starts while one holds a value only the other's version understands, until the setting is next written.

## Consequences

- A bad setting can no longer stop every refresh (`loadSchema` read it) or silently shift the week.
- Found while building decision 1, and asked of the owner rather than decided here: a property value that isn't JSON makes the task projection's `json_extract` fail, so no task query loads. ADR 088 judged an import its only source, and imports are now checked; a bug or a newer version could still leave one.
