# 221. Calendar periods in the filter language

- Status: **accepted (by owner, 2026-11-22, in conversation: "I accept your proposals for adr 221", the three open points as proposed; decision 4's spans as ADR 222 counts them, "Yes"); decision 3 amended by the owner, 2026-11-23, in conversation: `next fri` is the Friday of next week, by the week start ("Day of next week")**
- Date: 2026-11-22

## Context

The filter-language review of 2026-11-22 (`docs/reviews/2026-11-22-filter-language-review.md`, gap 1) ranked calendar periods the first gap a person coming from another app hits: `last week`, `next month`, `this year`, a day's name (`due <= fri`), week and month units (`today+2w`, `next 1m`), and ranges (`2026-10-01..2026-10-31`) are all parse errors. The owner took the review's advice on 2026-11-22: an ADR for calendar periods, before the launch, since saved views will depend on what the words mean.

What exists ([FILT-22], `packages/filter/src/ast.ts`, `grammar.peggy`, `dates.ts`):
- dates: `today`, `tomorrow`, `yesterday`, `today+3d`, `start_of_week`, `end_of_week`, `start_of_month`, `end_of_month` (written with underscores);
- spans, with `within` or `in`: `this_week`, `next_week`, `this_month`, `next Nd`, `past Nd` (today through `today+Nd`, ADR 222), `next 3h`, `past 3h`;
- the week starts on the day Settings says (`weekStart`).

## Decision

**Principles.**
- P1. A period is a span of whole days in the clock's zone, from its first day to its last; a week starts on Settings' week start.
- P2. One way to write each, the way people type it: words with spaces (`this week`, `start of month`). The underscore forms still read, so nothing typed before breaks, and are written back with spaces.
- P3. A span works wherever one does now (`within`, `in`), and against a comparison as the days it covers (decision 5), so `due < next week` means what it says.
- P4. Nothing is guessed: a word that could mean two things is refused, with what to write instead ([FILT-07]'s messages).
- P5. A stored filter keeps the period, never the dates it meant when saved: a view of "this week" moves with the week.

**The words.**
1. **Periods:** `this`, `next` and `last` with `week`, `month` and `year`: `due in last week`, `completed within this year`. `last week` is the whole week before this one, not the past 7 days (`past 7d` says that).
2. **Edges:** `start of` and `end of` with `week`, `month` and `year` (`start of year` is new).
3. **A day's name:** `mon` … `sun`, and the full names, is the next such day on or after today: on a Friday, `fri` is today. `next fri` is ~~the one after that~~ that day in next week, by the week start, as `next week` begins there (amended by the owner, 2026-11-23: the test promised below found that chrono's picker read it so, and the two disagreed when the coming Friday is already in next week: on a Saturday, `fri` and `next fri` are now the same day); `last fri` the most recent one before today. (The do-date picker reads `next fri` and `last fri` through the filter's own function, and a test holds the two together for every day of the week and every week start.)
4. **Units:** `w`, `m` and `y` beside `d`: `today+2w` is 14 days on; `today+1m` the same date next month, or that month's last day when it has no such date (31 Jan + 1m is 28 or 29 Feb); `next 2w` is today through `today+2w`, `next 1m` today through `today+1m` (ADR 222's counting); `past` mirrors them. `h` stays for `now` and hour spans only.
5. **A span against a comparison** (P3): `< span` is before its first day, `<= span` on or before its last, `> span` after its last, `>= span` on or after its first, `= span` within it, `!= span` outside it. So `due <= this week` is "due by the end of this week". This holds for every span, the existing ones too.
6. **Ranges:** `A..B`, both ends any date the language writes (`2026-10-01..2026-10-31`, `today..fri`, `start of month..today`), both ends included, with `within` or `in`, and as P3 says against a comparison. An end before the start is refused ("A range ends on or after it starts.").
7. **Not included:** quarters, weekends, fiscal years, a period relative to another field (`due < deadline`, the review's gap 9).

**The stored form** (P5, `packages/filter/src/ast.ts`; *as built, D178:* days keep `{ offsetDays }`, `{ nextDays }`, `{ pastDays }`, never rewritten; the new units take `{ offset, unit }` and `{ next | past, unit }`; a day's name is `{ weekday: 1–7, which: 'coming' | 'next_week' | 'last' }`; see *As built*): the named spans gain `last_week`, `next_month`, `last_month`, `this_year`, `next_year`, `last_year`; the dates gain `start_of_year`, `end_of_year` and `{ weekday: 0–6, which: 'next' | 'after_next' | 'last' }`; an offset is `{ offset: n, unit: 'd' | 'w' | 'm' | 'y' }` (`{ offsetDays }` still read, written as the new form only when the filter is saved again); a range is `{ from: <date>, to: <date> }`. Each has its decoder in the stored readers (§4 rule 3): a form this version doesn't know reads as needing repair ([PROP-12]).

**Where it shows.** The view editor's Text and Builder tabs take the words as typed ([UI-20]); the quick filter too ([UI-59]). Help's filter syntax lists them, each with an example the help test runs. No new screen.

## Where this lives

`packages/filter` only for the words: the grammar, the AST and its validator, `dates.ts` (each word to its days, one function), `format.ts` (written back with spaces). Core's drop rules ([INV-*]) treat a new span as the existing spans: a do date into it is its first day on or after today, or refused where it lies wholly in the past ([INV-18]'s kind). Spec: [FILT-22] split so days and hours each have their rule, a new [FILT-26] for periods, edges, day names, units and ranges, [FILT-07] for the messages.

## Sync impact

None written by the change itself. A view saved with a new word on an updated device reads as needing repair on a device not yet updated, until it updates (P5's decoders); its tasks aren't touched.

## Consequences

- People can write the periods other apps taught them; the review's first gap closes.
- The grammar grows by about a dozen productions; each is a round-trip test (parse, format, parse).
- Comparisons against a span (decision 5) change no existing filter's meaning: today a comparison with a span is refused.

## Revisit if

People ask for quarters, weekends, or a week counted from today rather than from the week start.

## Settled with the owner (2026-11-22)

1. A day's name on that day is today (decision 3).
2. `last week` is the calendar week before this one (decision 1); `past 7d` is the days before today.
3. Comparisons against a span are in (decision 5).

## As built

Unit 1 (the words): periods, edges, day names and units, read and written with spaces ([FILT-26], [FILT-02], [FILT-19]'s `:start_of_year`/`:end_of_year`), in `packages/filter` (`grammar.peggy`, `ast.ts`'s forms and readers, `dates.ts`'s `addMonths`, `addUnits`, `namedWeekday`, `format.ts`, `validate.ts`); a period that is over inverts to nothing ([INV-28]); Help's rows. Two stored-form details by the owner's delegation (D178): days keep their forms (`{ offsetDays }`, `{ nextDays }`, `{ pastDays }`), so an older device still reads every view it read; the new units are `{ offset, unit }` and `{ next | past, unit }` with `unit` `w`, `m` or `y`; a day's name is `{ weekday: 1–7, which: 'coming' | 'next_week' | 'last' }`, 1 = Monday, as the week start counts; the picker's `next fri` and `last fri` go through the same `namedWeekday`, so with a week start other than Monday the picker's `next mon` changed too ([CMD-21]). A date or a span reaches at most ten years from today, as `now` does. A day's name alone, for a field that isn't a date, is the word typed (an option named Mon).

Unit 2 (comparisons and ranges): a span against `=`, `!=`, `<`, `<=`, `>`, `>=` is the days it covers, every span of days and every range ([FILT-27]): one reading in `resolve.ts`'s `dateBounds` (each value's first and last day), for the compiler and the reference evaluator alike; a span of hours compares by its instants (`now.ts`, an `outside` test for `!=`). `A..B` is `{ from, to }`, each end a date or a relative date (`RangeEnd`), written `in A..B`; two dates out of order are refused, a relative pair out of order that day matches nothing. Inversion ([INV-29]): `<=` and `>=` against a span set its last or first day, as [INV-19]'s bound; `=` a period or a range is `in` it.
