# 222. A day span runs from today to the day `today+Nd` names

- Status: **accepted (by owner, 2026-11-22, in conversation: "To me, next + 0d intuitively is today. Next +1d is tomorrow … I'd rather do the intuitive thing than blindly mimic Todoist", then "Yes" to this as put to him)**
- Date: 2026-11-22
- Supersedes: ADR 220 (accepted earlier the same day, never built)

## Context

ADR 220 took the filter review's advice (`docs/reviews/2026-11-22-filter-language-review.md`, gap 2) that `next 7d` should cover 7 days, today included, as Todoist's "next 7 days" does. Thought through again, it would make the language disagree with itself: `today+7d` names a date, and `next 7d` would stop the day before it; `next 0d` would cover no day and need a refusal of its own (D177). What the app does now (`resolveRelRange`, `packages/filter/src/dates.ts`) is the reading the owner finds intuitive: `next 0d` is today, `next 1d` today and tomorrow, `next 7d` today through `today+7d`. The review's real finding was that nothing said so.

## Decision

1. `next Nd` is every day from today to the day `today+Nd` names, both included; `past Nd` from the day `today-Nd` names to today. So `due within next 7d` means `due >= today & due <= today+7d`, `next 0d` and `past 0d` are today, and no N is refused for being 0. The behaviour is unchanged; it is now written down.
2. A new spec rule, [FILT-25], says it, with the `today+Nd` equivalence; Help's filter syntax says it in its example ("`next 7d`: today through the day `today+7d` names").
3. The other units of ADR 221 (`w`, `m`, `y`) span the same way: `next 2w` is today through `today+2w`, `next 1m` today through `today+1m`.
4. D177 (`next 0d` refused) is moot.

## Where this lives

`resolveRelRange` (unchanged, now tested at its edges under [FILT-25]); Help's text in `packages/core/src/filter-help.ts`; [FILT-25] in `docs/spec/filters.md`.

## Sync impact

None.

## Consequences

- No saved view changes; nothing to tell people but Help's sentence.
- A person used to Todoist reads one day more than they may expect from `next 7d`; Help says what it covers.

## Revisit if

People keep reading `next 7d` as seven days.

## As built

[FILT-25] in `docs/spec/filters.md`; its test at `resolveRelRange`'s edges (`packages/filter/src/dates.test.ts`: N of 0, 1, 7 and 30, each the day `today±Nd` names); Help's sentence in `packages/core/src/filter-help.ts`. The code is unchanged.
