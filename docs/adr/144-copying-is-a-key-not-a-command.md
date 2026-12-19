# 144. Copying to the clipboard is a declared key and a button, not a palette command

- Status: **accepted (by owner, 2026-10-19, in conversation)**: amend [CMD-01], of the two shown (amend it; or a mechanism that lets a command start its clipboard write before the queue). Amended 2026-12-19 by the owner, in conversation: a command that copies (*Amendment 1*).
- Date: 2026-10-19
- Amends: [CMD-01] (every user action is a command)

## Context

[CMD-01] registers every user action as a command, and commands run as jobs in the queue (ADR 053), after the key or click that asked for them. WebKit (Safari, and the Mac app's webview) lets a page write to the clipboard only while that key or click is being handled, so a queued copy can be refused. The sync dialog's *Copy* of the recovery phrase ([UI-23]) and Settings → Sync's *Copy* of the owner id ([UI-77]) already start the copy in their own handler.

## Decision

A copy to the clipboard is a key declared by its screen or dialog (a `…_KEYS` keymap, so Help lists it, [UI-60]) and its button, both starting the copy in their own handler; the toast that says so follows in the queue. It is not a palette command.

## Where this lives

The keymaps in `packages/core/src/commands/keymaps.ts` (`SYNC_DIALOG_KEYS.copy`, `SYNC_SETTINGS_KEYS.copyOwnerId`, `ADD_DEVICE_KEYS.copy`, `DIAGNOSTICS_KEYS.copy`), each giving way to a selection (`textSelected`, `packages/ui/src/logic/keymap.ts`); the copy: `copyNow`, its one owner `apps/app/src/state/copy-now.ts` since 2026-11-19 (review F4 of 17360f9).

## Sync impact

None.

## Consequences

The palette doesn't offer a copy; its screen's key and button do.

## Revisit if

Browsers allow a clipboard write after the gesture's handler, or a copy is needed where no screen shows the text.

## Amendment 1 (2026-12-19): a command that copies

- Status: **accepted (by owner, 2026-12-19, in conversation: "Yes", to this text; the way chosen at B-227's plan, its question 5)**.

**Context.** *Revisit if* is met: *Copy link* (B-227, ADR 250 decision 18) copies a task's address, which no screen shows, from the list, the palette, the row's menu and the phone's task screen.

**Decision.**
1. **A command may be marked `copies`**, with a function that gives the text to copy from the state as it is when asked (the selection read then, never inside a job). Its key, its pick in the palette and its menu item each call `copyNow` in their own handler, before anything is queued; the command's job then runs in the queue as any command's, and says what happened ("Link copied"), or the copy's failure (`problemText`), never swallowed.
2. **One way:** the registry's dispatch (the key, the palette, the menus) is the one place that calls a `copies` command's text function and `copyNow`; no component or state module calls `copyNow` for it. The existing copies (the recovery phrase, the owner id, the device code, Diagnostics) stay as they are, a key and a button on their screen.
3. **[CMD-01]**: every user action is a command again, a copy included; the palette offers a `copies` command.
4. **A copying key behind keys typed ahead** (the owner, 2026-12-19, at the build's review): it can't copy then, its press not being the one the copy waits for; in its turn it says so, "Not copied: press ⌥C again" ([CMD-64]).

**Sync impact.** None.

**Consequences.** The palette, the row's menu and the phone's "⋯" offer *Copy link*; a later copy of something no screen shows is one more `copies` command. A test holds that the clipboard is written inside the handler (WebKit's rule), end to end in WebKit.

