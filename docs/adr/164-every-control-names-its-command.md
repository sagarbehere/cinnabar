# 164. Every control names its command: switches, selects and Settings' view buttons (R-148)

- Status: **accepted (by owner's delegation, 2026-10-20)**: R-148's canonical form and migration (`docs/reviews/2026-10-20-architecture-review.md`), with the choices D15 of `docs/reviews/2026-10-20-delegated-decisions.md` records
- Date: 2026-10-21
- Amends: ADR 101 decision 1 (switches and selects run their command as a `CommandButton` does); ADR 127 (Settings' "New view" and "Edit view…" are `view.new` and `view.edit`, no jobs of their own)

## Context

ADR 101 made `CommandButton` the way a control runs a command, and ADR 104 gave `ConfirmButton` a view to act on. But many Settings controls still emit an event that `App.vue` sends to a store action that only runs a command (R-148 lists them): the week start and theme selects, Export, the sync switch, the pin switch, "New view" and "Edit view…" (jobs named after `view.new` and `view.edit` that don't run them), Show tasks, the property panel's fields. `CommandButton` had no `view`, and `Switch` can only emit, so the components couldn't take the canonical path.

## Decision

1. **`CommandButton` takes `view`**, the view it acts on as if it were open, as `ConfirmButton` does (`ControlRun.view`).
2. **`CommandSwitch`** (`packages/ui/src/components/CommandSwitch.vue`) is a switch that runs `on` when turned on and `off` when turned off, with an optional `view`: the pin switch (`view.pin`/`view.unpin`) and the sync switch (`sync.resume`/`sync.pause`). `Switch` stays for a value a form holds until it is saved (the view editor's draft), and for one command that takes the value ("Set with P", `property.setP` with `on`, decision 3).
3. **A select or a field runs its command with its value** through `useCommand().run` (`packages/ui/src/logic/key-hints.ts`), the same runner `CommandButton` uses: the week start, the theme, the property panel's changes. A field whose command puts an error under it keeps its store action, since that action is where the error goes (`runThen`'s `field`): renaming a device, a tag or a property key, starting or joining sync.
4. **Settings' "New view" and "Edit view…" run `view.new` and `view.edit`** (on the selected view, as if open). Opened from Settings, the editor goes back there (`returnTo`), decided at the command's turn from the screen it runs on; `view.edit` on a view that isn't open opens it first, as the sidebar's menu does ([UI-57], [UI-58]).
5. **A store action that only runs a command goes**, its control running the command. Signature `command-wrapper-action` over `apps/*/src/state/**`: a member whose arrow body is a call of `d.run` or `d.runControl`, or of `d.runThen` with no handler (`{}`). `App.vue`'s handlers that only run a command: decision 6.
6. **A control can name the tasks it acts on** (`ControlRun.tasks`: their ids or their rows' keys), which the runner makes the command's target instead of the selection (`on`): a pane's field saves to the tasks it was typed for (ADR 055). The detail and several-tasks panes run `task.rename`, `task.setNotes`, `task.setProperty` and `task.setFlag` so; a tag link (a row's chip, the detail pane's Tags row) runs `tag.show`; the list runs `detail.open` (a double-click while several are selected) and `task.rename` on the row a click asked to edit ([UI-69]). Signature `command-wrapper-action` also reads `App.vue`'s handlers: one that runs a command named in it (`store.run('…'`). A menu or palette handing over a chosen id (`(id) => store.run(id)`) isn't one.

## Where this lives

`ControlRun` (`key-hints.ts`) and `apps/app/src/controls.ts`; `CommandButton.vue`, `CommandSwitch.vue`, `Chip.vue`, `TaskRow.vue`, `TaskList.vue`, `DetailPane.vue`, `BulkPane.vue`, `SettingsScreen.vue`, `ViewSettings.vue`, `TagSettings.vue`, `PropertySettings.vue`, the sync dialog; `apps/app/src/state/settings.ts`, `property-settings.ts`, `sync.ts`, `tag-list.ts`, `editor.ts`; `App.vue`; signature `command-wrapper-action`; `docs/architecture.md` §1's controls row.
