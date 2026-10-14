# 105. The view editor's question is drawn by ConfirmDialog (R-26)

- Status: **accepted (by owner, 2026-10-14, in conversation)**: option B, chosen after renders of A, B and C (decision 2); with B, decision 3's keys (the question holds every key) were part of the choice as shown. Built (2026-10-14).
- Date: 2026-10-14
- Amends: ADR 102 (the [UI-67] question's keys are the question's, not the editor's), [UI-67] ("where its Save and Cancel buttons are" goes: option B).

## Context

R-26 found three confirmation patterns: the modal `ConfirmDialog` (the [TREE-11] question), the two-step button (one `ConfirmButton` since ADR 104), and the view editor's inline `alertdialog` ([UI-67], `ViewEditor.vue`). R-26's canonical form keeps `ConfirmDialog` for questions. Read 2026-10-14, the two questions differ:

| | `ConfirmDialog` ([TREE-11]) | The view editor's question ([UI-67]) |
|---|---|---|
| Where | a modal over the app, dimmed behind | in the editor's right column, in place of Save and Cancel (the spec says so) |
| Answers | Cancel (Esc), the choices; one is the default, primary-coloured, focused, and takes Enter | "Keep editing" (focused; Esc), "Discard" (red); no default, so Enter presses the focused button |
| Keys shown | on each button (`Cancel Esc`, `Complete all ⏎`) | none |
| Keys held | all of them (a modal scope, ADR 102) | none: the editor's fields stay usable, and ⌘⏎ still saves |
| Look | 32px buttons, the message 15px semibold | 36px buttons, a red-bordered box, the message 15px semibold |

## Decision

1. **`ConfirmDialog` draws both questions.** It gains what the editor's question needs: a cancel label ("Keep editing" instead of "Cancel"), a question with no default answer (the focus then goes to the cancel button, and Enter presses the focused button), and a choice that destroys something (`danger`, red, like a `danger` command's look, ADR 104). The editor's markup, its focus code and its CSS go.
2. **Where it appears, and its look: the owner's choice** (renders shown with this ADR; **chosen: B**):
   - **A (recommended).** In place, as the spec says, with the question's look: `ConfirmDialog` in an inline placement (no overlay), its buttons showing their keys ("Keep editing Esc", "Discard"). One look for every question; nothing in the spec changes.
   - **B.** The modal question over the editor, as [TREE-11]'s. [UI-67] changes ("where its Save and Cancel buttons are" goes).
   - **C.** In place with today's look exactly (the red-bordered box, no keys shown): one component, two looks.
3. **Keys while it is asked** (A and C): as today. The inline placement takes no modal scope: Esc keeps editing (the editor's `cancel` key, as now), Enter presses the focused button, the fields stay usable and ⌘⏎ saves. With B, the question holds every key, as [TREE-11]'s does, so ⌘⏎ and typing wait until it is answered.

## Where this lives

As built (option B): `packages/ui/src/components/ConfirmDialog.vue` has `cancelLabel`, `danger` on a `ConfirmChoice` (`.cf-button.danger`), and, with no default answer, puts the focus on the cancel button (`focusDefault`), where Enter presses it (the `choose` key already passes Enter to a focused non-primary button). No inline placement: option B needs none. `packages/ui/src/components/ViewEditor.vue` draws the question with it (`DISCARD`); its `alertdialog`, `stayButton`, `.leaving` and `.button.danger` are gone, and its Esc only cancels (`VIEW_EDITOR_KEYS.cancel`, its sheet words now "Cancel"), since the question's modal scope takes every key first (ADR 102's `dialog` layer). Save and Cancel stay visible behind the dimmed overlay.

What makes each point true, and its test: the question over the editor holding every key, the `ConfirmDialog`'s modal scope and Reka's overlay (`tests/e2e/leave-screen.spec.ts:39`: ⌘⏎ while it asks saves nothing; it fails on the old inline question, which saved); "Keep editing" focused, Enter and Esc keeping, Discard going (the same test; `screen-keys.spec.ts` for ⌘ keys and the footer); the look, `ConfirmDialog.story.vue`'s two new variants and `ViewEditor.story.vue`'s last (one theme now: a modal per copy would overlap).

Spec: [UI-67] says where it asks and that it holds the keys. `docs/architecture.md` §1 "Confirmations" loses its *(to move)* mark.

## Sync impact

None.

## Consequences

One component for questions; a later question (Phase 4's sync warnings, say) has one way to be asked, in a modal or in place.

## Revisit if

A question needs answers or keys that neither placement fits.
