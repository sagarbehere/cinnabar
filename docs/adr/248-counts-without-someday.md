# 248. Counts without Someday: the heading shows both numbers, each view's badge chooses

- Status: **proposed** (the owner, 2026-12-04: "Yes", to writing it up; then, the same day, the badge shows one number, the wording names Someday in each choice, and the web app gets it at once; reviewed before it is built, then built after the owner accepts it)
- Date: 2026-12-04
- Amends: [VIEW-21] (the sidebar's count, its choice and its defaults), [UI-04] (the header's count)
- Relates to: ADR 240 decision 4 (a stored form older apps can't read), [DATA-30] (Someday is inherited)

## Context

The owner keeps a project's ideas he won't build soon under a parent task, *Backlog*, in his Cinnabar project view, and marks it Someday, so its subtasks are Someday too ([DATA-30]). He wants to see that backlog in the project view, as a project tool shows one, but its tasks make the view's count large: the sidebar's "10" for a project with one real task read as "I'm behind" (2026-12-04). A filter with `& !someday` keeps the count honest but hides the backlog from the view, which he doesn't want.

Today a view's count ([UI-04]) is every task it matches, without muted parents or leaving tasks, and the sidebar shows the same number when the view's choice says so ([VIEW-21]: *Show count in sidebar*, stored in `layout_opts.count` as true or false; with none stored, on for Inbox, Today and views a person makes, off for the other built-in views).

Weighed in the conversation: a rule that no count includes Someday tasks was proposed and withdrawn. It would impose one opinion on every view, including a Someday view whose owner wants its count (the owner, 2026-12-04: "Cinnabar is not opinionated software in that way ... we let the user choose, with a sane default that reflects our opinion"). A checkbox on the filter was rejected earlier the same day: it would be a second way to decide which tasks a view shows.

## Decision (proposed)

1. **Two numbers, named.** A view's count is split in two: its **tasks**, the matched tasks not in Someday, and its **someday**, the matched tasks in Someday (own or inherited, [DATA-30]). Each counts every task the view lists, as the count does now (without muted parents or leaving tasks). Core decides both.
2. **The heading shows both:** "Friday, 4 December · 1 task · 8 someday". A part that is zero is left out ("· 8 someday" alone in a view of Someday tasks; "· 12 tasks" alone, as today, in a view without them); with both zero, "· 0 tasks", as today. No setting: it is what the view holds.
3. **The sidebar's badge is the view's choice**, extended from on or off to three, and shows **one number**, whichever the choice says (the owner, 2026-12-04): *Off*; the tasks number alone; or both numbers added. In the view editor's Display section where *Show count in sidebar* is now: the label **Count in sidebar**, its choices **Off**, **Excluding Someday** and **Including Someday**, each naming Someday so neither reads as "all tasks" (the owner: "just 'Tasks' does not make it clear").
4. **Defaults, worked out when read, never written** ([VIEW-21]'s way): *Without Someday* for Inbox, Today and every view a person makes; *Off* for the other built-in views, the Someday view among them; and when a person turns the Someday view's count on, the choice offered first is *With Someday*.
5. **Stored values carry over:** a stored `true` reads as the view's default kind of count (decision 4's), `false` as *Off*; the new values are two strings. A value that is none of these reads as no choice, as now. Nothing is rewritten. *Reset view to default* clears the choice, as now.

## Sync impact

`layout_opts.count` stays part of the view's display settings, a whole value (§4 rule 2), so nothing new is written per row. Its two new string values (`'excluding'`, `'including'`) are a stored form older apps don't read: an older app reads them as no choice and shows its own default (on, counting everything, for the views that show a count by default). Nothing is lost and nothing is written back; only a badge differs between an updated device and an older one until both run a release that reads them.

**The release** (the owner, 2026-12-04): the web app gets it at once; the Mac and iPhone apps at their next release, whenever enough work has gathered. That departs from ADR 240 decision 4, which holds a stored form older apps can't read back from the web app until a native release reads it. The case for the exception: the only effect on an older app is a badge counting Someday tasks for a view whose choice was set elsewhere, a display difference with no data at stake, and the heading is unaffected. The owner accepted it as an exception to ADR 240 (open point C).

## Consequences

- An existing view that shows its count now shows its tasks without Someday (decision 5): the default changes the badge's meaning in every account, by design, and is one choice away from the old meaning per view.
- The heading shows a second number wherever a view holds Someday tasks: All tasks and Anytime among them ("40 tasks · 12 someday").
- On the phone's views screen the badge follows the same choice, as it does now.

## Open points

- **A.** The words: **Count in sidebar**: *Off*, *Excluding Someday*, *Including Someday* (decision 3). Alternatives weighed: *Without Someday* / *With Someday* (shorter, but "with" reads like a feature); *Not counting Someday* / *Counting Someday too* (clear, long on a phone).
- **B.** Settled: the badge shows one number (the owner, 2026-12-04).
- **C.** Settled (the owner, 2026-12-04: "Yes to the exception"): the web app at once, an exception to ADR 240 decision 4 for a display-only difference (Sync impact), named here, so ADR 240's rule stays as it is for stored forms that carry data.
- **D.** The heading while the quick filter narrows the view ([UI-59]: "3 of 12 tasks" today). Recommendation: the narrowed list's two numbers against the view's: "3 of 1 task · 2 of 8 someday" is too much; instead "3 of 9 tasks" (the narrowed list against both numbers added), as the quick filter is about the list on screen, not the count's meaning. To be checked by the review.

## Implementation plan (for the review before building)

Spec first, in the same commit as the code: [VIEW-21] (the three choices, their stored values, the defaults, the carried-over `true`), [UI-04] (the two parts, a zero part left out, the quick filter's line), [UI-21] (the editor's choice). One unit; the web app at once if open point C is accepted.

1. **Filter and core: the counts.** `viewCounts` (`packages/core/src/view-counts.ts`) returns two numbers per view, `{ tasks, someday }`, from one query as now: for each view, `sum(f AND NOT s)` and `sum(f AND s)`, where `f` is the view's compiled filter and `s` is the filter `someday` compiled by the same compiler (`fixedFilter('someday')`, so the inherited value is read as every filter reads it, [DATA-30]), never SQL written by hand. A view that needs repair still has no count ([PROP-18]). Measured at 10,000 tasks against today's (`npm run test:perf`'s counts, if it times them; else a probe): the query sums twice as many expressions.
2. **Core: the choice.** A type `CountChoice = 'off' | 'excluding' | 'including'`. `countChoice(layoutOpts, view)` replaces `showsCount` and `countsByDefault`: a stored `'excluding'` or `'including'` is itself; `false` is `'off'`; `true` is the view's *kind when on*; anything else is no choice, then the view's default. The defaults from the built-in seeds (`Seed.counted` becomes `Seed.count?: CountChoice`, and a seed's *kind when on*: `'including'` for the Someday view, `'excluding'` otherwise), never from reading a view's filter. `badgeNumber(choice, counts)`: undefined, `tasks`, or `tasks + someday`. Unit tests for every stored form (`stored-readers.test.ts`: the reader tolerates what the editor never writes).
3. **Core: the words.** `taskCountText` becomes the heading's text from both numbers: "1 task · 8 someday", "12 tasks", "8 someday", "0 tasks"; the quick filter's "3 of 9 tasks" (open point D). `plural` for each part. The view editor's preview count ([UI-21]'s "12 tasks" under the filter) uses the same text, so the preview needs the two numbers too: the editor's preview query gets the same `s` split.
4. **The app.** `state.counts` holds `{ tasks, someday }` per view (`app-state.ts`, `loading.ts`); `chrome.ts`'s `countOf` asks `countChoice` and `badgeNumber`; its `countText` calls the new text. The phone's views screen reads the same sidebar entries, so it follows.
5. **The editor.** `packages/ui/src/logic/view-editor.ts`: the draft's count choice is one of the three; choosing writes `layout_opts.count` alone and only when it changed (`changedFields`, §4 rule 1), as now; showing the view's default until chosen, as now. `ViewLayout.vue`: the switch becomes a choice of three (the shared select or segmented control the Display section already uses, not a new control), its keyboard path as the section's other controls have, its touch path on the phone (ADR 173).
6. **Tests:** core units for the counts (a Someday parent with open subtasks: each subtask counted as someday; a subtask with its own Someday off under a Someday parent, as inheritance says), the choice's reader, the badge and the words; the editor's logic; `chrome.test.ts` for the badge; one end-to-end test by keyboard (the choice set in the editor, the badge and the heading read); the stories and snapshots of the Display section and the header (`visual-change:`). The CHANGELOG's *Unreleased*: the heading's second number and the sidebar's new choice, in plain words.

## Not chosen

- **No count includes Someday tasks, anywhere:** one opinion imposed on every view.
- **A filter checkbox to hide Someday tasks:** a second way to decide what a view shows; the filter already can (`!someday`, or the Builder's "Someday is no").
- **A per-view setting only for the badge, with the heading's one number:** the heading has room to show what the view holds, and would otherwise disagree with the badge.
