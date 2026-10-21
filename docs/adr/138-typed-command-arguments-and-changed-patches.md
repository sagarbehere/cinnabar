# 138. Typed command arguments, then patches only a diff can make (`Changed<T>`)

- Status: **accepted (by owner, 2026-10-18, in conversation)**: option A, typed command arguments first, then `Changed<T>`; then the three open points, each as recommended (decisions 4–6); amended 2026-10-20 (Q69: `task.setProperty` by id)
- Date: 2026-10-18
- Builds: B-02 (`docs/backlog.md`), ADR 134 decision 8's guard for lesson 4

## Context

Lesson 4: an editor saves what it opened with. R-110 found the view editor sending every column of its draft, so a rename made on another device while the editor was open was written back. ADR 126 fixed it by hand: the view editor sends `changedFields(opened, draft)` and the row editor `rowEditOf(…)`; `Tx` also writes only what differs from the stored row (ADR 084). B-02 asked for the guard: a `Changed<T>` patch type that only those two functions make, so an editor can't send its whole draft.

Reading the code (2026-10-18) found why a type alone can't hold it. Commands receive their arguments untyped: `run(id: string, args?: unknown)` in the app's runner (`apps/app/src/runner.ts`, `apps/app/src/state/commands.ts`). A command declares its arguments with `add<A>({ … run: (ctx, args: A) })`, but no caller is checked against `A`. A `Changed<ViewPatch>` made by `changedFields` would lose its type at `run('view.save', …)`, and anything else could pass a whole draft. The same gap means `add<{ id: PropId }>` (B-01) isn't checked where it's called.

Measured: 43 commands, 29 with declared arguments; 32 `run`/`runThen` calls with a literal id in product code and 333 in tests; 42 calls whose id is a variable (keys, menus, the palette, buttons by command id).

The owner chose between: A, typed command arguments, then `Changed<T>`; B, `Changed<T>` only inside ui and the app (the `run` boundary stays open); C, no new type, a two-replica test per editor instead. The owner chose A (2026-10-18).

## Decision

1. **Typed command arguments.** One interface, `CommandArgs` in `packages/core/src/commands/`, maps each command id to its arguments (`undefined` for none). `add` takes the id as a key of it and its `run` gets that type; the app's `run`, `runThen` and `runNow`, and the test store's, take `<K extends keyof CommandArgs>(id: K, args: CommandArgs[K])`. A command id that isn't a key, or arguments of the wrong shape, don't compile.
2. **`Changed<T>`.** A branded patch type in core. Core's operations that apply an editor's save take it: `updateView` (through `view.save` with an id) takes `Changed<ViewPatch>`, the row edit's save takes `Changed<RowEdit>`. Only `changedFields` (`packages/ui/src/logic/view-editor.ts`) and `rowEditOf` (`packages/ui/src/logic/quick-entry.ts`) make one, through one function core exports, and an ownership signature limits that function to those files (and tests).
3. **Two units,** in this order, each reviewed: decision 1 (it changes every command and caller and nothing else), then decision 2.

4. **Calls by a variable id** (keys, menus, the palette, `CommandButton`) are typed too: the id is a `keyof CommandArgs`, and such a call compiles only for a command whose arguments may be `undefined`. Every path is checked (the owner, 2026-10-18).
5. **The view save's repair patch** (`viewRepairPatch`, ADR 124) goes in `changedFields`: it takes the stored view as well and lays what saving repairs under the person's changes, so one function still makes a view's `Changed` patch (the owner, 2026-10-18).
6. **Only the two editors** that hold a draft of several fields take `Changed<T>`: the view editor and the row editor. A save of one field (a view's pin, a property's name in its panel, a field of the detail pane) sends that field by construction, and `Tx` writes only what differs (the owner, 2026-10-18).

## Where this lives (decision 1 built, 2026-10-18)

- `packages/core/src/commands/args.ts`: `CommandArgs`, one entry per command, `undefined` among an entry's types when it can run without; `CommandId`; `BareCommandId`, the commands that can run without (what a key, the palette, a menu item may name); `ArgsOf<K>`, `ArgsThen<K, T>` and `ArgsFor<K>` (`runThen`'s and `runNow`'s), which don't split a union of ids: a call naming any command that needs its arguments must pass them, and a union of commands whose arguments differ takes none (`SameArgs`: the three date commands share theirs); `CompleteAgain` (the one command a question runs again, `task.moveTo` with a view, ADR 131). `Add` (`kit.ts`) ties a command's `id` to its entry, and gives a key or the palette only to a bare command; `Command.run` is a property, not a method, so its parameter is checked one way. `registry.paletteIdOf(text)` is where text becomes an id (the palette's pick), refusing a command the palette doesn't offer (gone with R-161, 2026-10-21: the palette's pick carries the id the registry listed, typed).
- The app: `run`, `runThen` and `runNow` (`apps/app/src/state/commands.ts`, their types `QueueRun`, `QueueRunThen`, `JobRun` in `apps/app/src/runner.ts`), the store, menus (`MenuItem.id`), the Sidebar's, TaskList's and ContextMenu's events, `CommandButton` and `ConfirmButton` (generic components, `args` typed by `command`), `ViewNotice`'s actions, `controlRunner`.
- Typing them found arguments no declaration had: `edit.undo`'s `{ version }` (a toast's Undo) and a property command's `{ key }` alone (a pane's field opening that property's values). Both are in `CommandArgs` now.
- A picker runs the command its kind names, with a literal id. `P` (`task.setPriority`) only opens the values of its property; the pick sets them with `task.setProperty` and the key the picker shows, so a `P` moved while the picker is open doesn't send them to another property.
- Every interface member that is a function is a property, not a method (ESLint `@typescript-eslint/method-signature-style`, the owner, 2026-10-18): a method's parameters are checked both ways, which is how an untyped `run(command: string, args: unknown)` once accepted a typed one.
- One place stays looser, with its reason in the code: a control may leave out arguments its command needs (a component's prop can't be optional by command), so `controlRunner` passes what it has; the command then fails, and the queue reports it.

## Where this lives (decision 2 built, 2026-10-18)

- `packages/core/src/changed.ts`: `Changed<T>` (`Readonly<T>` and a brand with a private name: a plain object never has it, a spread drops it, so a changed patch with more fields spread over or under it is a plain patch again, and a field can't be set on it afterwards; the one gap is `Object.assign`, which TypeScript lets write a read-only object) and `asChanged`. Signature `changed-brand` (`asChanged` named at all, casts of both forms, type arguments) allows `asChanged` only in `changed.ts`, `packages/ui/src/logic/view-editor.ts` (`changedFields`) and `packages/ui/src/logic/quick-entry.ts` (`rowEditOf`); tests may call it to build a save's input.
- `changedFields(opened, draft, stored)` lays `viewRepairPatch(stored)` under the changes (decision 5; it was in the app's `saveView`).
- `CommandArgs['view.save']` with an id takes `Changed<ViewPatch>`, as `updateView` does. `CommandArgs['task.rename']` takes `RowSave`: `Changed<RowEdit>`, or `{ title }` that can carry nothing else (the detail pane's, decision 6). `editTaskInRow` takes `{ id, edit: Changed<RowEdit> }` (the edit no longer spread with the id, which would drop the brand). The row editor's emits and the store's `saveRowEdit` carry `Changed<RowEdit>`.
- `packages/core/src/changed.test.ts` names each form that must not compile: a literal or a variable patch, a whole view with an id, an id that may be missing, a spread over or under a changed patch, a field set on one, a `Partial` of one, a union with a plain member, a type parameter bounded by the plain type.

## What makes each rule true

- Decision 1: the type checker, on every call in product code and tests; a test with `@ts-expect-error` for an unknown id and for wrong arguments.
- Decision 2: the type checker; the signature (tested for what it catches and lets through); a `@ts-expect-error` test that a draft passed as a patch doesn't compile. `tests/sync/edits.test.ts` keeps its two-replica tests of the real flow (open, edit elsewhere, save).

## Amendment (2026-10-20, Q69; R-127)

**Accepted (by owner, 2026-10-20, in conversation)**: Q69 of `docs/reviews/2026-10-20-decisions.md`, option 1. The picker held a key so that "a `P` moved while the picker is open doesn't send them to another property"; an id does that and also survives a rename or a key two properties share ([DATA-39]). `task.setProperty`'s arguments are `{ id: PropId; value } | { id: PropId; toggle } | { id: PropId }`; the picker of a property's values holds its id (ADR 125 decision 5).

## Sync impact

None directly: no stored data changes. It keeps saves from writing back what another device changed (§4 rule 1).

## Consequences

Every command and every call of one changes once; tests that call commands with wrong or missing arguments stop compiling and are fixed. A new command declares its arguments in one place.

## Revisit if

A command needs arguments whose type depends on more than its id.
