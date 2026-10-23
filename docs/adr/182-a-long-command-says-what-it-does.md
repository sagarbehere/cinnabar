# 182. A long command says what it does: "Importing N tasks…" while an import runs

- Status: accepted (by owner's delegation, 2026-10-20), D50; the owner asked for it (B-49, 2026-10-23: "nothing implied the file was selected")
- Date: 2026-10-23
- Amends: ADR 177 ([UI-92]'s "Working…" gives way to the dialog while it shows)

## Context

An import of 10,000 tasks takes 7–16 s in a browser on a Mac (B-52), longer on an iPhone. Choosing the file shows nothing until "Working…" after a second ([UI-92]), which says only that something is slow, not that the file was taken. Keys and presses made meanwhile wait their turn ([CMD-47]); a press on a row behind the import runs after it, on a list the import has changed.

Command events (`ctx.notify`) are returned only when a command ends (ADR 061), so a command can't announce itself while it runs; the job that runs it can, at its turn.

## Decision

1. **A command may declare `working(args)`**, the words a dialog shows while it runs, worked out from its arguments, as `lingers(args)` is. Only `data.import` declares it: "Importing 42 tasks…" (the number written as [EXP-06]'s toast writes it), the file's tasks not deleted (as [EXP-06] counts them), or "Importing…" for a file that isn't an export this version reads (it is refused at once).
2. **The job that runs such a command shows the dialog from its turn until it ends** (`runNow`, the one place every path runs a command: a control, a key, the palette), then [EXP-06]'s toast or the refusal says how it went. It is shown at the job's turn, not when queued: until then the jobs before it are what the app is doing.
3. **The dialog has no buttons and no keys of its own**: keys that run commands wait their turn as always ([CMD-47]); a press behind it lands on its backdrop and does nothing. It holds no key scope and takes no focus, so Tab still moves the focus behind it, and a key a screen handles at once (Settings → Sync's copy) still acts (review F2 of 9c60331). A screen reader hears it as a polite status.
4. **While it shows, "Working…" doesn't**; after 30 seconds the dialog adds [UI-92]'s second words ("Still working. If this doesn’t finish, quit and reopen <app name>.").
5. **Undo and Redo of an import show "Working…"**, not the dialog: they are the history's commands, which revert or reapply rows and know nothing of a file (review F1 of 9c60331).
6. **It says how long it may take and shows that it is alive** (amended 2026-10-23, the owner: "the user may think the app has frozen" during a 15 s import): a second line, "This can take a minute. Keep the app open.", and a ring spinning by a CSS `transform` animation, which browsers run off the main thread, so it keeps turning while Evolu's write holds the page (B-52; the browsers' behaviour, which no test here can hold, seen by eye); under reduced motion it doesn't move.

## Where this lives

`packages/core/src/commands/registry.ts` (`Command.working`, `registry.workingText`); `packages/core/src/commands/import.ts` (`importingText`, counting through the import's own reading of the file, `fileTaskCount` in `operations/import.ts`); `apps/app/src/state/commands.ts` (`runNow` sets `state.working`); `packages/ui/src/components/WorkingDialog.vue`, shown by `App.vue`. Spec [EXP-10]; [UI-92] names the exception.

## Sync impact

None: it writes nothing.

## Consequences

- The file is read twice: once for the count, once by the import. Measured at 10,000 tasks (2026-10-23, two runs each), the import's time doesn't move beyond noise: Chromium 15.79–15.85 s before, 15.77–15.86 s after; WebKit 7.35 → 7.31 s.
- The three modal dialogs that wrote their width as `440px` take `--dialog-w` with this one.
- Another long command (the agent's bulk work, a merge of two accounts) gets the dialog by declaring `working`.

## Revisit if

The import becomes fast enough that the dialog only flickers (well under a second at 10,000 tasks).
