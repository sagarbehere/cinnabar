# 248. Counts without Someday: the heading shows both numbers, each view's badge chooses

- Status: **accepted (by owner, 2026-12-04, in conversation)**: "I accept ADR 248 as it stands", after its design review; earlier the same day: the badge shows one number, the choices name Someday, the web app gets it at once as an exception to ADR 240 decision 4, "1 task · 8 in Someday", "3 of 9 shown", and a stored `true` meaning *Including Someday*
- Date: 2026-12-04
- Amends: [VIEW-21] (the sidebar's count, its choice and its defaults), [UI-04] (the header's count), [UI-59] (the quick filter's line)
- Relates to: ADR 240 decision 4 (a stored form older apps can't read), [DATA-30] and [DATA-31] (Someday is inherited, unless its inheritance is turned off), [PROP-18] (a view that needs repair)

## Context

The owner keeps a project's ideas he won't build soon under a parent task, *Backlog*, in his Cinnabar project view, and marks it Someday, so its subtasks are Someday too ([DATA-30]). He wants to see that backlog in the project view, as a project tool shows one, but its tasks make the view's count large: the sidebar's "10" for a project with one real task read as "I'm behind" (2026-12-04). A filter with `& !someday` keeps the count honest but hides the backlog from the view, which he doesn't want.

Today a view's count ([UI-04]) is every task it matches (a muted parent or a leaving task matches no filter, so neither is counted), and the sidebar shows the same number when the view's choice says so ([VIEW-21]: *Show count in sidebar*, stored in `layout_opts.count` as true or false; with none stored, on for Inbox, Today and views a person makes, off for the other built-in views).

Weighed in the conversation: a rule that no count includes Someday tasks was proposed and withdrawn. It would impose one opinion on every view, including a Someday view whose owner wants its count (the owner, 2026-12-04: "Cinnabar is not opinionated software in that way ... we let the user choose, with a sane default that reflects our opinion"). A checkbox on the filter was rejected earlier the same day: it would be a second way to decide which tasks a view shows.

A design review of this ADR and its plan (2026-12-04, before any code) found no blocker; its findings are folded in below: done tasks under a Someday parent, the meaning of a stored `true`, the words, a view needing repair, the editor's preview count, the editor's contract, and the tests.

## Decision

1. **Two numbers, named.** A view's count is split in two: the matched tasks that are **open and in Someday** (own or inherited, [DATA-30]; not when Someday's inheritance is turned off and the task's own is unset, [DATA-31]), which is what the Someday view lists; and **the rest**. A done task is in the rest, so the Logbook and All tasks never call finished work "in Someday". Each counts every task the view matches, as the count does now. Core decides both.
2. **The heading shows both:** "Friday, 4 December · 1 task · 8 in Someday". A part that is zero is left out ("· 8 in Someday" alone in a view of Someday tasks; "· 12 tasks" alone, as today, in a view without them); with both zero, "· 0 tasks", as today. No setting: it is what the view holds. On the phone the two parts are each kept whole, so the line breaks between them, never inside one.
3. **The quick filter's line** ([UI-59]): while it narrows the view, "3 of 9 shown": the list on screen against everything the view matches, both numbers added. "Tasks" is not reused there with another meaning than the heading's. The quick filter's bar shows the same words.
4. **A view that needs repair** ([PROP-18]) has no count in the sidebar, as now. One that still lists its tasks because only its grouping is gone ([VIEW-18]) shows the list's own count in its heading, split the same way.
5. **Only the heading and the badge split.** A group's heading count ([UI-43]) and a parent's "N below" ([UI-10]) describe the list on screen and keep counting Someday tasks with the rest.
6. **The sidebar's badge is the view's choice**, extended from on or off to three, and shows **one number**, whichever the choice says (the owner, 2026-12-04): *Off*; the rest alone; or both added. In the view editor's Display section where *Show count in sidebar* is now: the label **Count in sidebar** (worded to fit the label column at the largest text size, checked in its story), its choices **Off**, **Excluding Someday** and **Including Someday**, each naming Someday so neither reads as "all tasks" (the owner: "just 'Tasks' does not make it clear"). The phone's views screen shows the same badge.
7. **Defaults, worked out when read, never written** ([VIEW-21]'s way): *Excluding Someday* for Inbox, Today and every view a person makes; *Off* for the other built-in views, the Someday view among them. A built-in view a later version adds, unknown to this one, is *Off*, as now.
8. **The stored values.** `layout_opts.count` holds `false` (*Off*), `true` (*Including Someday*: what "on" counted until now, so a choice made before keeps its meaning, in this view and in one copied from it by *Save as view*), or `'excluding'` (*Excluding Someday*), the one new value. A value that is none of these reads as no choice, as now. The editor writes exactly these three and nothing else, only when the choice changed (§4 rule 1). Nothing is rewritten. *Reset view to default* clears the choice, as now.

## Sync impact

`layout_opts.count` stays part of the view's display settings, a whole value (§4 rule 2), so nothing new is written per row. Its one new value, `'excluding'`, is a stored form older apps don't read: an older app reads it as no choice and shows its own default (on, counting everything, for the views that show a count by default); `true` and `false` mean to an older app what they mean here. Nothing is lost and nothing is written back (`layout_opts` has no write check on `count`); only a badge differs between an updated device and an older one until both run a release that reads it.

**The release** (the owner, 2026-12-04): the web app gets it at once; the Mac and iPhone apps at their next release, whenever enough work has gathered. That departs from ADR 240 decision 4, which holds a stored form older apps can't read back from the web app until a native release reads it. The exception, accepted by the owner ("Yes to the exception"): the only effect on an older app is a badge counting Someday tasks for a view set to *Excluding Someday* elsewhere, a display difference with no data at stake, and the heading is unaffected. ADR 240's rule stays as it is for stored forms that carry data.

## Consequences

- A view that shows its count with no choice of its own now counts without Someday: the default changes those badges in every account, by design. A view whose count was switched on by hand keeps counting everything (decision 8).
- A person's view that lists only Someday tasks, with no choice of its own, goes from a badge to none (its tasks are all in Someday). The CHANGELOG says how to have it back: *Count in sidebar: Including Someday*.
- The heading shows a second part wherever a view holds open Someday tasks: All tasks and Anytime among them ("40 tasks · 12 in Someday").

## Open points

- **A.** Settled: **Count in sidebar**: *Off*, *Excluding Someday*, *Including Someday*; the label's fit at the largest text size checked in the story, shortened if it doesn't fit.
- **B.** Settled: the badge shows one number.
- **C.** Settled: the web app at once, an exception to ADR 240 decision 4 (Sync impact).
- **D.** Settled: "3 of 9 shown" (decision 3).
- **E.** Settled: "8 in Someday" (decision 2).
- **F.** Settled: a stored `true` is *Including Someday* (decision 8).

## Implementation plan

Spec first, in the same commit as the code: [VIEW-21] (the three choices, their stored values, the defaults), [UI-04] (the two parts, a zero part left out, a view needing repair, only the heading and the badge split), [UI-59] (the quick filter's line), [UI-21] (the editor's choice). One unit; the web app at once.

1. **Core: one way to count, by filters.** The SQL now inside `viewCounts` (`packages/core/src/view-counts.ts`) moves into a core function over compiled filters, `filterCounts(ctx, schema, filters)`, returning `{ rest, someday }` for each; `viewCounts` calls it for the views, and the view editor's preview calls it for the draft's filter, instead of the preview's `outline.count` (`apps/app/src/state/editor.ts`), so there is one way to count. The Someday split is the filter `open & someday` compiled by the same compiler (`fixedFilter`), never SQL written by hand, so inheritance and its setting are read as every filter reads them. One statement, as now: `SELECT (s) AS k, sum(f0), sum(f1), … FROM tasks_v GROUP BY 1`, each view's filter evaluated once per task; `s`'s parameters first, then each filter's, tested with filters that have parameters (`#work`, `do <= today`). Timed at 10,000 tasks in the built app (`tests/perf` doesn't time the counts: a probe, through the existing `the counts` timing).
2. **Core: the choice.** `type CountChoice = 'off' | 'excluding' | 'including'`. `countChoice(layoutOpts, view)` replaces `showsCount` and `countsByDefault` (renamed, so no old caller compiles): `false` → off, `true` → including, `'excluding'` → excluding, anything else → the view's default (decision 7, from the built-in seeds: `Seed.counted` becomes `Seed.count?: CountChoice`). `storedCount(choice)` gives what the editor writes (`false`, `true`, `'excluding'`). `badgeNumber(choice, counts)`: undefined, `rest`, or `rest + someday`. Unit tests in `views.test.ts`, the existing [VIEW-21] test (`views.test.ts:786`) rewritten, not a second one added: every stored form, a value of another type, `true` copied by *Save as view*, a built-in unknown to this version.
3. **Core: the words.** `taskCountText` becomes the heading's text from both numbers, `plural` for each part, the two parts kept whole for the phone's wrapping: "1 task · 8 in Someday", "12 tasks", "8 in Someday", "0 tasks"; and the quick filter's "3 of 9 shown". The editor's preview count uses the same text.
4. **The app.** `state.counts` holds `{ rest, someday }` per view (`app-state.ts`, `loading.ts`: the type change breaks every caller until moved); `chrome.ts`'s `countOf` asks `countChoice` and `badgeNumber`; its `countText` calls the new text, the list's own split for a view needing repair whose list shows (decision 4). The phone's views screen reads the same sidebar entries.
5. **The editor.** `packages/ui/src/logic/view-editor.ts` is given the view's `CountChoice` default from core instead of `countByDefault: boolean`; its draft holds one of the three; choosing writes `layout_opts.count` (`storedCount`) alone and only when it changed (`changedFields`). `ViewLayout.vue`: the checkbox becomes the Display section's existing select, under the label column, with its keyboard path and its touch path on the phone (ADR 173).
6. **Tests and snapshots.** Core units for the counts: an open subtask of a Someday parent counted as in Someday; a done one counted in the rest; one under a Someday parent with Someday's inheritance turned off ([DATA-31]) counted in the rest; filters with parameters. The editor's logic; `chrome.test.ts` for the badge and the heading. The fixture holds a Someday task (`seed/fixture.ts`), so the headings of All tasks and Anytime change: about 79 count assertions across 9 end-to-end specs and the app's state tests are swept, each asserting the whole text, not `toContainText` (which would pass with a wrong split). One end-to-end test by keyboard: the choice set in the editor, the badge and the heading read. Stories and snapshots: the header of All tasks and Anytime, the quick filter's bar, the editor's Display section at the largest text size and at phone width (`visual-change:`). The CHANGELOG's *Unreleased*: the heading's second part, the sidebar's new choice, and how to keep a view's old count.

## Not chosen

- **No count includes Someday tasks, anywhere:** one opinion imposed on every view.
- **A filter checkbox to hide Someday tasks:** a second way to decide what a view shows; the filter already can (`!someday`, or the Builder's "Someday is no").
- **A per-view setting only for the badge, with the heading's one number:** the heading has room to show what the view holds, and would otherwise disagree with the badge.
- **A stored `true` as each view's default kind** (the first draft): a copy made by *Save as view* would change its meaning, and a built-in view unknown to this version would have none.
- **"8 someday"** (reads as a typo alone) and **"3 of 9 tasks"** ("tasks" meaning all of them there, and only the rest in the heading).

## As built (2026-12-04)

- **The label at the largest text size:** "Count in sidebar" wraps onto two lines in the editor's 130px label column at 24px, cleanly between words, beside its choice (the story *at the largest text size (24px)*). "Sidebar count" wraps too; only a one-word label ("Count") would fit, and it loses its meaning, so the owner's wording stays (open point A).
- **Speed:** the count query at 10,000 tasks, measured in Node's SQLite, 22.5 ms against 19.4 ms for the unsplit query: one statement, each filter evaluated once per task. Not measured in the built app; the statement Evolu's SQLite runs is the same.

