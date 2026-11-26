# 144. Copying to the clipboard is a declared key and a button, not a palette command

- Status: **accepted (by owner, 2026-10-19, in conversation)**: amend [CMD-01], of the two shown (amend it; or a mechanism that lets a command start its clipboard write before the queue)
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
