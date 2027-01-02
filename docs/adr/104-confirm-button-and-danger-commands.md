# 104. One two-step button, and a destructive command's look declared on the command (R-26)

- Status: **accepted (by owner, 2026-10-14, in conversation)**. Settled first: the two-step button becomes one `ConfirmButton`, and the Trash's "danger" look by command id goes with it (R-26; the review note F1 of `9efd39a`). Then, shown this ADR as proposed: decision 2 as recommended (A), decisions 3–5, and P1 (nothing else changes). Built (2026-10-14); amended by ADR 132; amended 2027-01-02 (*Amendment*: the menus, the selection bar)
- Date: 2026-10-14
- Amends: ADR 101 (a `CommandButton`'s look follows its command, decision 3; the runner learns a view target, decision 2).

## Context

R-26 found the two-step button ("Delete…", then "Delete Today") copied three times. Read 2026-10-14:

| | Settings → Views | Settings → Tags | Settings → Properties |
|---|---|---|---|
| Buttons | Reset… (plain, [UI-58]), Delete… | Delete… ([UI-65]) | Delete… ([PROP-11]) |
| Armed label | "Reset Today", "Delete Today" | `deleteTagTitle` ("Delete #work from 7 tasks") | "Delete Estimate" |
| Look, idle → armed | Reset: the plain button → bold; Delete: red outline → filled red | red outline → filled red | red outline → filled red |
| CSS of `.delete`, `.delete.confirm` | identical in all three (Tags' `.button` adds flex for its other buttons) | | |
| Disarms | on another view selected; after the click | on another tag; after the click | on another property (not after the click: the property goes) |
| The click | emits `reset`/`delete`; the store runs `view.reset`/`view.delete` on that view (`runOnView`) | emits `delete`; the store runs `tag.delete` | emits `delete`; the store runs `property.delete` |

So the three look and behave alike; nothing visible needs choosing. Measured in the dev build (Chromium, Settings → Tags): a keyboard user who presses Enter on "Delete…" loses the focus to the page (`document.activeElement` is `body`), because `v-if`/`v-else` swaps the element; the next Tab happens to land on the armed button.

The "danger" look is chosen by the caller, by id, in two places: the Trash's row buttons (`:class="{ danger: c.id === 'trash.purge' }"`, review note F1 of `9efd39a`) and the bulk pane's Delete (`class="action danger"` on `CommandButton command="task.delete"`). The Settings buttons write theirs in each copy's CSS. A new control for a destructive command has to know to add it.

## Decision

1. **One `ConfirmButton.vue`** (ui) draws the two-step button: an idle label ("Delete…", "Reset…"), the armed label, and a look (`danger` or plain) taken from its command (decision 3). The first click arms it and the second runs the command. It disarms when its `subject` (the view's id, the tag, the property's id) changes, and after it runs. Its pixels are today's: the stories of the three Settings components are compared strictly (ADR 103), so any difference fails `verify:fast`.
2. **It runs its command itself, like `CommandButton`** (ADR 101: a control's look and its click come from one id). The runner (`controlRunner`, `apps/app/src/controls.ts`) learns a `view` target beside `row`: `view.reset` and `view.delete` run on that view (`onView`, as `runOnView` does today); `tag.delete` and `property.delete` take their `args`. So the Settings components stop emitting `reset`/`delete`, and the store's `viewActions.reset`/`remove`, `tagActions.remove` and the properties' `remove` go. *(The other way, B: `ConfirmButton` emits `confirm` and reads the command only for its look; less change, but one id for the look beside another the parent runs, the case ADR 101 removed. Recommended: this decision, A.)*
3. **A command declares that it destroys** (`danger: true`, beside `screen` and `lingers`, ADR 064): `task.delete`, `trash.purge`, `view.delete`, `tag.delete`, `property.delete`. `CommandButton` and `ConfirmButton` add their `danger` class from it; no component compares ids or writes `danger` by hand on a control that runs a command (a signature, `danger-by-hand`, its let-through lines written first). The menus don't read it (P1). The view editor's red "Discard" answers the [UI-67] question rather than running a command; R-26's next unit (the inline `alertdialog`) decides its place.
4. **The focus stays on the button when it arms** (the same element changes its label), so Enter, Enter deletes from the keyboard and Tab isn't needed. Esc still closes Settings, as today. *(Visible to a keyboard user only. Today's focus loss is a bug by [CMD-01]'s keyboard path; within R-26 if the owner agrees.)*
5. **No new wording and no new spec rule:** [UI-58], [UI-65] and [PROP-11] already say "asks once more" and give the armed labels; `ConfirmButton` takes them as they are.

## Found while writing it

- **P1. Menus and the Empty trash button.** Flagging `task.delete` could also turn the context menu's "Delete task" red, and `trash.empty` (not two-step, plain look, runs at once and can be undone) could be flagged too. Proposed: neither changes. Menus keep one look for every item, and Empty trash keeps its plain button and isn't flagged, so only what is red today stays red. Say if you want either.

## Where this lives

- `packages/ui/src/components/ConfirmButton.vue`, with its story; the Map's "Confirmations" row (`docs/architecture.md` §1) and §3's "Show a menu, a confirmation…" lose their *(R-26)* marks.
- `packages/core/src/commands/registry.ts`: `danger?: true` on a command; the registry gives `dangerOf(id)`; ui gets it with the command's key (`useCommand()`, `packages/ui/src/logic/key-hints.ts`).
- `apps/app/src/controls.ts`: `view` in `ControlRun`, with tests in `controls.test.ts`; the store's `viewTarget` gives it (a view gone runs nothing, as `runOnView` did). The "In sidebar" switch's `view.pin`/`view.unpin` run through it too, so `runOnView` is gone.
- `packages/core/src/commands/views.ts` (`addViewCommands`): the view commands moved out of `defaults.ts`, registered at the same place so the palette's order stays, to make room for the flag under `defaults.ts`'s size limit.
- Removed: the three copies' markup, state (`confirming`, `confirmDelete`) and CSS, the Trash's and bulk pane's hand-written `danger`.
- Tests: `controls.test.ts` (a view target runs on that view); the registry's test (the five commands declare it, nothing else); the existing end-to-end tests of [UI-58], [UI-65], [PROP-11] and [UI-63] carry the wiring, run once with the second click broken to see them fail; one new end-to-end test for decision 4 (Enter, Enter deletes a tag, and fails today).
- Spec IDs touched: none changed. Searched: `git grep -n 'once more'` finds [UI-58] and [UI-65], which stay.
- What makes each decision true, and its test: decision 1, `ConfirmButton.vue`'s `armed` and its `subject` watch (`tags.spec.ts`, "Delete… asks once more from the keyboard"; the strict snapshots of the three Settings stories and `ConfirmButton.story.vue`); decision 2, `click()` calling `useCommand().run` and `controlRunner`'s `view` branch (`controls.test.ts`; `settings-views.spec.ts`, `settings.spec.ts`, `tags.spec.ts` press the buttons); decision 3, `danger` in `Command` (`registry.ts`), read by `dangerOf` (the store, the stories' setup) through `DANGER_OF` (`commands.test.ts` lists the five; signature `danger-by-hand`, `scripts/arch/arch.test.ts`); decision 4, one `<button>` whose label follows `armed` (`tags.spec.ts`, which fails on the old copies).

## Sync impact

None: it changes how a command is reached, not what it writes.

## Consequences

A new destructive command is red wherever a control shows it, by declaring it once. The store loses five actions. The Settings components get smaller (R-26's settings-lists unit follows).

## Revisit if

A destructive command needs a different look in different places, or the menus should mark destructive items.

## Amendment (2027-01-02): the menus mark them too

Accepted (by owner, 2027-01-02, in conversation: "Yes", to red words in every menu).

*Revisit if* named it. The one menu (`ContextMenu.vue`: a right-click's, a long-press's, a "⋯"'s) draws an item whose command is `danger` with its words in red, and nothing more: no fill, no question, as a task deleted goes to the Trash with an Undo. iOS's menus do so, and the same deletion was already red in the pane for several tasks and the Trash. *Remove repeat* and *Skip this one* change a task and aren't marked. The palette stays plain: it is searched by typing. The phone's selection bar ([UI-85]) marks its *Delete* the same way (the owner, the same day: "delete in phone select bar should be red to").
