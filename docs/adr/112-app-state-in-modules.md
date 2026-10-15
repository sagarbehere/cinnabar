# 112. The app's state in modules, each tested in Vitest (R-30)

- Status: **accepted (by owner, 2026-10-15, in conversation)**: decisions 1–4 as written and decision 5's order, both asked as written here; decision 1's rule widened to every `.ts` file in `apps/app/src` but `main.ts` (the owner's choice (a), 2026-10-15, in conversation; see "Amended"). Units 1–2 built (see "Built"); units 3 onward not built. Settled before: Q20 in `docs/reviews/2026-10-01-decisions.md` (no component tests; the store reads the DOM only through injected functions, so its modules are unit-testable as R-30 splits it; "the first store-module split arrives with unit tests that run without a DOM"), and R-30's canonical shape in the review (an `apps/app/src/state/` folder of small modules, one section at a time, each with tests).
- Date: 2026-10-15
- Amends: none

## Context

`apps/app/src/store.ts` is 1,524 lines in one closure (`createAppStore`), at its size limit in the ratchet baseline, with no unit tests. Measured 2026-10-15:

- **The DOM is gone from it already** (Q20's step): focus arrives as `textFocused`, timers as ui's `windowTimers`, the `document` listeners moved to `App.vue` (R-25). What keeps it out of Vitest now is one import: it takes ui's presentation logic from `@cinnabar/ui`, whose index also exports every `.vue` component, which Vitest can't load (`docs/architecture.md` §2: "a module with unit tests doesn't import `@cinnabar/ui`").
- **Core's test helpers can't be reached from `apps/`**: `@cinnabar/core` exports `.`, `./app-info` and `./seed`; `openTestCore`, `fixedClock` and the readers in `packages/core/src/testing.ts` are not exported (the deferral of R-11 b2's review F2 names this).
- **Three findings wait for it**, deferred because the store couldn't run in Vitest: R-27's review F4 of `9bcada4` (nothing fails if a Settings list move stops being awaited, `selection.down`); R-26's review F1 of `f953c3b` (the right-click menus' items, `menuItem`, `contextMenu`, `viewMenu`, `trashMenu`, are covered only end to end); and R-07's last part (a task row's `status` is a `string` in filter's `TaskRow`, the store's rows and four components, not `open | done`).
- The review's list of unused members (`store.ts:1826-1831` then) was read before 2026-10-01 and the store has changed since; each is re-checked when its section moves.

## Decision

1. **ui's logic gets its own entry**, `@cinnabar/ui/logic` (`packages/ui/src/logic/index.ts`, no `.vue` file reachable from it); `@cinnabar/ui`'s index re-exports it beside the components, so components' users are unchanged. The app's state code imports ui only from `@cinnabar/ui/logic`; a dependency-cruiser rule refuses `@cinnabar/ui` (the root) or any `.vue` file from every `.ts` file in `apps/app/src` but `main.ts` (amended 2026-10-15, below), type-only imports included. The types the app takes from ui move out of the `.vue` files that declare them into `packages/ui/src/logic/` (no `.vue` file reachable from the entry).
2. **Core exports its test helpers** as `@cinnabar/core/testing` (`packages/core/src/testing.ts` as it is). A dependency-cruiser rule allows it only from test files (`*.test.ts`) outside core, so product code can't import it. *(Built, unit 1: the rule, `test-helpers-only-in-tests`, also lets a test helper (`*/testing.ts`) import it, since decision 4's `state/testing.ts` builds on `openTestCore`, and it holds that helper to test files too.)*
3. **The state lives in `apps/app/src/state/`, one module per section**, each a function `createX(deps)` that returns its actions and computed values. `deps` names only what that module uses: the shared reactive state (one `AppState`, created by `state/app-state.ts`, the object the store has today, typed there), core's context, the registry, the queue (`enqueue`/`post`, ADR 053), the clock, and any other module it calls, passed in. No module reads `document` or `window` (an ESLint `no-restricted-globals` rule on `apps/app/src/state/**`, at zero). *(Built, unit 1: the rule covers `store.ts` too, at zero, since the whole store runs in Vitest; the `AppState` alias, `ReturnType<typeof createAppState>`, is exported with its first user, unit 2, as knip refuses an export nobody imports.)* `store.ts` becomes the composer: it creates the state and the modules in order and returns the same public surface `App.vue` and the dev hook (`window.__cinnabar`) use today, so nothing outside the store changes in a split unit.
4. **Tests**: each module has a Vitest file beside it (`state/<module>.test.ts`) that builds the store, or only the modules it needs, over `openTestCore` with the SQLite stand-in, a fixed clock and a memory `LocalState`, through one helper (`state/testing.ts`, `createTestStore(options)`); the tests name the spec IDs they cover. The first unit adds a test that the whole store opens in Vitest and runs one command.
5. **The order, one module per unit of work**, each split with its tests and its moved code meeting every rule (`docs/architecture.md` §6: code moved into a new file meets every rule; `store.ts`'s baseline only falls):
   1. **Groundwork**: decisions 1, 2, the `AppState` type and `createTestStore`, and the store opened in Vitest (no module moved yet).
   2. **Menus** (`state/menus.ts`: `menuItem`, `contextMenu`, `viewMenu`, `trashMenu`, `trashCommands`) *(Built, unit 2: there is no `trashMenu`; `trashCommands` is the Trash row's buttons and its menu both)* with unit tests of each menu's items ([UI-50], [UI-57], [UI-63], [UI-61]): closes R-26's review F1 of `f953c3b`.
   3. **Settings** (`state/settings.ts`: opening Settings, the lists' selection, the panels' actions) with a test that `selection.down` in a Settings list resolves only after the panel has loaded: closes R-27's review F4 of `9bcada4`.
   4. **Loading and rows** (`state/loading.ts`: `loadOutline`, `loadRows`, `refresh`, `reloadScreen`, `followList`), with R-07's last part: filter's `TaskRow.status` typed from `STATUS_VALUES`, through the store's rows and the four components and their stories (type checking is its test).
   5. Then, in this order: selection, the entry row, pickers, lingering, the view editor, the Trash and Help, the quick filter, the panes, and the command runner's wiring last (what is left in `store.ts` is the composer).

### Amended (2026-10-15, before unit 1)

Reading `store.ts` before building unit 1: besides its own import of ui's root, the store reaches it through three app modules it imports at run time (`drag.ts`: `draggedSubtree`, `listDropAt`, `GHOST_OFFSET`; `today.ts`: `createTodayTick`, `windowTimers`; `toast-words.ts`: `formatDayDate`), so a rule on `state/**` and `store.ts` alone could pass while the store still couldn't load in Vitest. Asked with two scopes: (a) every `.ts` file in `apps/app/src` but `main.ts`, which makes §2's sentence "a module with unit tests doesn't import `@cinnabar/ui`" a rule for the whole app layer, `App.vue` keeping the components; (b) everything reachable from `store.ts`. The owner chose (a).

### Built

- **Unit 1, the groundwork** (this unit's commit):
  - Decision 1: `packages/ui/src/logic/index.ts` and `packages/ui/package.json`'s `./logic`; `packages/ui/src/index.ts` re-exports it. The types the app took from `.vue` files moved into ui's logic: `IconName` (`logic/icons.ts`, as `ICON_NAMES`, `Icon.vue`'s map held to it by its type), `RowData` (`logic/rows.ts`), `PreviewRow` and `RuleCheck` (`logic/view-editor.ts`), Settings' and Help's shapes (`logic/screens.ts`). Every app `.ts` module imports `@cinnabar/ui/logic`; `.dependency-cruiser.arch.mjs`'s `app-takes-ui-logic-only` refuses the root or a `.vue` file from them but `main.ts` (checked on a must-catch case each: a value import of the root, a type import of a `.vue` file; none on today's tree). `controls.ts`' copy of ui's `ControlRun`, made only because of the old restriction, is folded.
  - Decision 2: `packages/core/package.json`'s `./testing`; `test-helpers-only-in-tests` (must-catch: `store.ts` importing it).
  - Decision 3: `createAppState` (`apps/app/src/state/app-state.ts`), the store's reactive object moved as it was, `PickerKind` with it. Context's "the DOM is gone from it already" was not true of two calls the store made while it was created: `watchToday` (`document`'s `visibilitychange`) and `exposeQueueHold` (`window`). They are injected now, `watchDay` and `exposeQueue` in `AppOptions`, called from `App.vue` with the same clock at the same moment (no behaviour change). `eslint.arch.config.js`: `no-restricted-globals` (must-catch: `document` and `window` in `app-state.ts`).
  - Decision 4: `createTestStore` (`apps/app/src/state/testing.ts`: `openTestCore` with `fixedClock`, a memory `LocalState` and theme, a new account, the store signing as the test core, its storage faults collected); `apps/app/src/state/store.test.ts` opens the whole store and runs `view.jump.1` and `task.toggleComplete` ([CMD-45], [CMD-33]). Broken twice before trusting it: `store.ts` importing ui's root fails the file (Vitest can't load a `.vue`), and the store not listening to `onChange` fails its assertion.
- **Unit 2, the menus** (this unit's commit): `createMenus` (`apps/app/src/state/menus.ts`) takes the state, the store's `titleOf` and `keyOf`, and `viewCommands` (the open view's available commands, nothing selected); the store keeps only the call. A command's shown title and key were worked out in four places each (the problem reporter, the notice's buttons, the menus, the palette; the tooltips, the menus, the palette, the drag's hint, and the stories' setup): now the store's one `titleOf` and core's `registry.keyOf` (tested in `commands.test.ts`). `AppState` is exported for its first user. Tests: `apps/app/src/state/menus.test.ts` ([UI-50] one task and several, [UI-57] a built-in view and your own, opened by its right-click, [UI-63] the Trash row, [UI-61] the keys).

## Where this lives

`packages/ui/src/logic/index.ts` and `packages/ui/package.json`'s `exports` (decision 1); `packages/core/package.json`'s `exports` (decision 2); `.dependency-cruiser.arch.mjs` (the two import rules), `eslint.arch.config.js` (`no-restricted-globals` on `apps/app/src/state/**`); `apps/app/src/state/` (decision 3); `apps/app/src/state/testing.ts` and each `state/*.test.ts` (decision 4). `docs/architecture.md`: §1's App and UI rows name each module as it moves (a new row "App state", owner `apps/app/src/state/`); §2's app bullet replaces "a module with unit tests doesn't import `@cinnabar/ui`" with decision 1's rule. `docs/progress.md`'s "Deferred from reviews" (unit tests of the store's wiring) closes with unit 1.

## Sync impact

None: no write changes; every module calls the same commands and core functions the store calls today.

## Consequences

- The store's wiring gets unit tests, the three deferred findings close with their modules, and `store.ts` falls under its size limit as sections leave.
- Each unit moves code without changing behaviour, so its end-to-end tests are its guard; a unit that must change behaviour stops and asks.
- About twelve units of work; units 1–4 are the ones with findings attached.

## Revisit if

A module needs another module's internals (the split is along the wrong line), or a module's tests need a DOM.
