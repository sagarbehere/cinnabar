# 260. A reminder is a task with a bell: dismissed, not completed

- Status: **superseded by ADR 263** (2026-12-20: reminders retired before 0.12.0's release). Was: **accepted (by owner, 2026-12-18, in conversation: "a: Let's go with the dimmed bell b: stays, shown as overdue as a task is c: agreed d: agreed")**; built 2026-12-18 after its plan's independent design review (the plan, as built: `docs/reviews/2026-12-18-adr-260-plan.md`)
- Date: 2026-12-18
- Amends: — (adds a kind of task; [UI-105]'s reminders and [DATA-17]'s repeats unchanged)

## Context

A task with a time already reminds ([UI-105]). The owner (2026-12-18) keeps two kinds of things with times: things to do at a time ("call the plumber at 3"), which are tasks and whose tick is right, and notices ("dentist at 4", "Mum's birthday", "school closes early"), where there is nothing to do but be told, so a tick asks the wrong question. Weighed in conversation:

| Option | Cost | Verdict |
|---|---|---|
| Leave it: read the tick as "done with it" | none | the nitpick stays |
| **A reminder is a task marked as one** | a synced field, its paths, its look and words | chosen to write up: notices get dates, times, repeats, notifications, sync, the agent and undo from tasks, which is what they need |
| Reminders as a separate entity | a second copy of tasks' machinery (storage, sync rules, views, the agent's tools) | rejected: mostly duplication |
| Key the look to a tag (`#reminder`) | small | rejected: a tag's name meaning something is the special case lesson 14 guards against |

The looks were rendered (2026-12-18, `~/cinnabar-renders/2026-12-18-reminder-bells/`, the app in WebKit, light and dark, the Mac and the iPhone): an open reminder a bell where the circle is; a dismissed one (A) the bell struck through, the owner's first idea, (B) the bell dimmed with a muted title, (C) a bell with a tick, in the accent, (D) a filled bell in the accent, as a done task's filled circle. The owner leans to B. Against A: the struck bell is the Mac's and iOS's sign for *muted* or *notifications off*. On B: the list already dims a row shown only for context ([UI-43]: muted, a lighter check), so a dismissed reminder must stay told apart from one (its bell's shape; the Logbook and done filters showing it).

## Decision

1. **A task has a kind: a task (the default) or a reminder.** It is the task's own value, set and changed like any other field. Everything a task has, a reminder has: dates and times, repeats (a birthday every year), a parent and subtasks, tags and properties, views, sync, undo, the agent.
2. **Its look:** in every list row and the detail pane, a reminder shows a bell where a task shows its circle, the same size and press area ([UI-32]); dismissed, the same bell dimmed and its title muted (render B, the owner's choice), kept apart from a context-only row ([UI-43]) by the bell's shape. Only the glyph and its words change: the row's layout, chips and keys are a task's.
3. **Dismissing is completing.** The bell runs the same command as the circle (`task.toggleComplete`, X, ⌘.), writing what a completion writes ([DATA-58]): a repeating reminder moves to its next occurrence ([DATA-17]), leaving its done copy; it leaves Today as a done task does and is in the Logbook. Only the words differ: *Dismiss* / *Dismissed* / *Undismiss* where a task says *Complete* / *Completed* / *Reopen*, in the control's label, the toast, the palette and the agent's answers, beside `completeVerb` in core's `task-words.ts`.
4. **Notifications are unchanged:** a reminder reminds at its times exactly as a task does ([UI-105]); one with a date and no time appears in the morning summary.
5. **Setting it:** a command to make a task a reminder and back (each in the palette with a key, its hint shown as [UI-61] says); a row in the detail pane (the touch path on the phone, ADR 173); a field the agent's `create_task` and `update_task` take, and its reads return; the filter language's field (`kind = reminder`, `kind = task`: the language has no `field:value` form; corrected at the design review), so a view can show or hide reminders; export and import carry it.
6. **Stored as a new synced column on `task`** ([DATA-23], append-only), its absence read as a task. An older app sets the column aside unread and shows a reminder as a task, so the web app goes out only once the mark names a native version that reads it (ADR 240 decision 4, ADR 254); it ships in the next native release.

7. **A reminder whose time has passed and isn't dismissed stays,** shown as overdue as a task is; nothing writes by the clock (§4 rule 4).
8. **No quick-entry word** for now: the command, the detail pane and the agent make one.
9. **The Logbook lists dismissed reminders** with done tasks, as a history.

**Settled at the design review** (2026-12-18; its implementation plan, `docs/reviews/2026-12-18-adr-260-plan.md`, which lands with the build, and the plan's independent review; the owner: "Yes, I accept the four principles and B as the key"):

10. **A reminder speaks of dismissing** wherever one reminder's completion is spoken of (the control, the toast, the Logbook, the subtasks question, a dismissed reminder's notice, the agent's answers); counts, field names and filters keep a task's words.
11. **A selection is named by what it holds:** all reminders, a reminder's words; any task among them, a task's words; a place that can't see the selection (the palette's title) names both ("Complete or dismiss").
12. **The kind is a field like any other built-in**, offered wherever its nearest siblings (the Inbox and Someday flags) are: the detail pane, the pane for several, the menus, a view's rules (so a "Reminders" view can make one), the filter; nowhere new.
13. **One toggle makes a task a reminder and back, on `B`.**
14. **A task's kind is stored only when it is a reminder:** a task's is absent (never written as "task"), and a copy or an import never writes an absent kind, so an older replica meets the new column only once a reminder exists.
15. **Released in one pile** (the owner: "we just release a new version of agents and apps all as one big release pile"): the agent that reads the kind goes out right after the mark of the native release that writes it (ADR 254's order); no test build of the agent in between (the owner: "Just tell me when to stop using the agent and start using it again"): 0.1.0 refuses writes once a kind exists, so the owner is told to stop when he first makes a reminder on a test build on his account, and to start again once his agents are updated to the release's.
16. **The dismissed bell is render B's, at about 1.5:1, a reasoned exception to the 3:1 a control keeps** (the owner, 2026-12-18, after three renders, `~/cinnabar-renders/2026-12-18-reminder-bells/`: B at 3:1 blurred dismissed into open, and open bells in the text colour made the difference less clear to him than B: "the greatest distinction between dimmed and not dimmed to my eye"). The open bell is a task's tick circle's colour; the dismissed one is it at 0.4, its title muted. Why the exception holds: the state is also in the title's colour and in `aria-checked`; the bell keeps its whole press area; and *Undismiss* is the toggle on the keyboard and in the menus, so nobody must find the faint bell to undo it. The exception is to be written where the style is (`docs/architecture.md` §7's form), in the unit that draws the bell.

## Where this lives

- **Core:** the kind's reader (absent or unknown read as a task, lesson 6), its writer as an operation inside `undoable()`, the verbs beside `completeVerb`, the agent's steps' field; the filter field in `packages/filter`'s catalogue.
- **Storage:** the column in `schema.ts`, the snapshot, the import's checks.
- **UI:** `Checkbox.vue` draws the bell by the kind (its one drawing of the check), the detail pane's row; tokens only for its colours.
- New row in `docs/owners.md`: a task's kind. Spec: [DATA-…] (the field), [UI-…] (the look), [CMD-…] (the command), [FILT-…] (the field), [AGENT-10]/[AGENT-23] (the tools), written before the code.

## Sync impact

One new column, written only by the kind's operation, one scalar per task, so two devices changing it merge by the later write (§4 rule 2). Completion's columns are unchanged. Older apps can't read it: the release order above.

## Consequences

Notices stop looking like chores, with no second system to keep. A reminder is still a task underneath: it counts in a view's count, and a filter that doesn't name the kind shows both. About one to two units after acceptance, with an end-to-end test by keyboard and snapshots of both looks.

## Revisit if

Reminders need something tasks can't give (snoozing a notice, a reminder at a time unrelated to its date), which would argue for more than a kind.
