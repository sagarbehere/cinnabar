# 195. *Mark processed* is offered only for a selection holding a task in the Inbox

- Status: accepted (by owner, 2026-11-04, in conversation: "Write up your proposed admission in ADR that I am accepting. Go ahead and build it.")
- Date: 2026-11-04
- Amends: ADR 151 decision 3 (*Mark processed* in the right-click menu of every task or selection), [CMD-18], [UI-50]

## Context

*Mark processed* (`E`, [CMD-18]) sets the selected tasks' own `inbox` to no. The task list's menu ([UI-50]) is the same in every view, so the item shows on a task in Today or Anytime, where it does nothing for most tasks: their `inbox` is already no (its default, [DATA-31]). The owner asked (2026-11-04) whether the item belongs there at all, since only the Inbox needs it, and the app has no view-specific menu items.

Hiding it by the open view would key a behaviour to one view ("nothing in code refers to them", [VIEW-12]'s section) and miss an Inbox task listed in another view. The registry already decides where every command is offered, by its `when` (Undo while there is something to undo, Restore in the Trash, Pause sync while syncing), and one `when` governs the menu, the palette and the key alike. Its context carries no task values, so it can't yet tell whether a selected task is in the Inbox.

## Decision

1. ***Mark processed* is offered only while a selected task's effective `inbox` is yes** ([DATA-28], [DATA-31]: its own value, or its nearest ancestor's): its `when`, so the menu, the palette and `E` follow it together. A field, not a view: it shows for every task in the Inbox, and for a task elsewhere that still carries the flag (one captured in the Inbox, then given a date: marked processed, it won't return there when the date is removed, [VIEW-12]).
2. **The command's context says it** (`inboxSelected`): yes when a selected task's effective `inbox` is yes, no when every selected task's is no, and absent when it isn't known: a selected task not loaded (a selection larger than the rows drawn), or no list (the agent). Absent, the command is offered, as now: it writes only what changes (§4 rule 1). Core decides it (`selectionInInbox`), from the rows the app has loaded.
3. **The task list's menu lists it only when offered**, as it lists the phone's moves (`offeredOf`).
4. **"Inbox: no" stays offered whenever tasks are selected** ([CMD-52]): it sets a value deliberately, as "Inbox: yes" and "Inbox: as parent" do.

## Where this lives

- `packages/core/src/commands/flags.ts`: `selectionInInbox`, and *Mark processed*'s `when`; `CommandContext.inboxSelected` in `registry.ts`.
- `apps/app/src/state/commands.ts`: the context's `inboxSelected`, from `state.rows`; `apps/app/src/state/menus.ts`: the item through `offeredOf`.
- Spec: [CMD-18], [UI-50]. Tests: core's flags test (the rule, each of yes, no and unknown), the app's menu test (a filed task, one captured then dated, one not loaded), and end to end the item in an Inbox task's menu (`flags.spec`) and not in a filed task's (`context-menu.spec`).

## Sync impact

None: it changes when a command is offered, not what it writes.

## Consequences

- The menu outside the Inbox is one item shorter for most tasks; `E` there does nothing, where it ran and wrote nothing.
- A selection of thousands of tasks, most not loaded, keeps the item (unknown reads as offered).

## Revisit if

The app gets view-specific menus, or the agent needs to know whether a task is in the Inbox before acting.
