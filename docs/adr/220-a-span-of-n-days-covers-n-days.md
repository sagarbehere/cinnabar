# 220. A span of N days covers N days, today included

- Status: **accepted (by owner, 2026-11-22, in conversation: took the filter review's recommendation "`next 7d` covers 7 days, today included, as Todoist does")**; `next 0d` by the owner's delegation (D177); **superseded by ADR 222** the same day, before any of it was built
- Date: 2026-11-22

## Context

The filter language's day spans, `due within next 7d` and `completed within past 7d` ([FILT-22]'s day half, `{ nextDays }` and `{ pastDays }` in the model), are resolved by `resolveRelRange` (`packages/filter/src/dates.ts`) as today through today+N: eight days for `next 7d`. Neither the spec nor Help says how many days a span covers. The filter-language review of 2026-11-22 (`docs/reviews/2026-11-22-filter-language-review.md`, gap 2) found it against Todoist, whose "next 7 days" covers 7. It has to be settled before people save views after the launch, since a later change would move every saved view's edge by a day without a word.

The hour spans (`next 3h`) already cover exactly N hours from now ([FILT-22]); the day spans are the odd ones out.

## Decision

1. `next Nd` is today and the N−1 days after it: N days. `past Nd` is today and the N−1 days before it. So `next 1d` and `past 1d` are today alone, and `next 7d` on a Sunday is Sunday to Saturday.
2. A span has at least 1 day: `next 0d` and `past 0d` are refused when typed or saved ("A span needs at least 1 day: `next 1d` is today."), as `next 0h` is ([FILT-22]). The most is unchanged.
3. A stored `{ nextDays: 0 }` or `{ pastDays: 0 }` (saved before this, or synced from an older version) reads as needing repair, with that reason, as any stored filter this version refuses ([PROP-12]): the view shows its red dot and matches nothing until it is edited. (D177: the old meaning, today alone, is `next 1d` now; reading 0 as "today" would keep a form the writer refuses alive, and reading it as empty would hide the view's tasks without a word.)
4. Timed values follow the days: a due time on today+N−1 is within `next Nd`; one on today+N isn't.
5. A new spec rule, [FILT-25], says what a day span covers; Help's filter syntax says it in its example ("`next 7d` is today and the 6 days after it").

## Where this lives

`resolveRelRange` in `packages/filter/src/dates.ts`, the one place a day span becomes dates; the evaluator and the SQL compiler both take its answer. The refusal: `validate.ts`, beside the hours' (one check, its message from one place). Help's text: `packages/core/src/filter-help.ts`. The drop rules' inverse of a day span ([INV-09]'s kind: the do date set to today) is unchanged, since today is still in every span. Tests that name a day span's edge (`git grep -n "nextDays\|pastDays\|next [0-9]*d\|past [0-9]*d" -- '*.test.ts' tests`) are rechecked: each that counted today+N as inside changes with this.

## Sync impact

None written. A saved view's span reads one day shorter on a device with this version than on one without it, until both are updated; no value is rewritten.

## Consequences

- Every saved view with a day span shows one day fewer, at its far edge. The CHANGELOG says so.
- The calendar periods (ADR 221) build on the same counting.

## Revisit if

People read `next 7d` as "the 7 days after today", today excluded.
