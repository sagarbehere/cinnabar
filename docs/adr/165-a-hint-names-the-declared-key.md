# 165. A hint names the declared key, never the key written out (R-132)

- Status: **accepted (by owner's delegation, 2026-10-20)**: R-132's canonical form (`docs/reviews/2026-10-20-architecture-review.md`); the screens' close buttons and the notation path, D17 of `docs/reviews/2026-10-20-delegated-decisions.md`
- Date: 2026-10-21
- Amends: ADR 102 decision 6 (a hint reads the key a keymap declares)

## Context

ADR 102 decision 6 made the keymaps in `packages/core/src/commands/keymaps.ts` the source of every key that isn't a command's. The hints mostly wrote the key again, in three forms (`hint('Cancel', 'keys:Escape')`, `keyText('Enter')`, the `ESCAPE` constant), so changing a key in its keymap left its tooltip showing the old one (R-132 lists 17 places).

## Decision

1. **`useKeyHint()` and `useKeyText()` take a declared key** (`ScopedKey`: `hint('Save view', VIEW_EDITOR_KEYS.save)`) and show its first key. A string no longer compiles.
2. **A screen's close button runs `detail.close`**, the command Esc runs ([CMD-28]: the innermost thing open, here the screen), as a `CommandButton` labelled for the screen ("Close settings", "Close help"): its key comes with the command (ADR 101), so no keymap declares Esc again.
3. **Keys that data declares and binds itself** keep a notation path, `useKeyNotation()` (`key-hints.ts`): help content's `{keys:…}` placeholders (`HelpText.vue`) and a question's choice keys (`ConfirmDialog.vue`, which binds the same `key` it shows). Signature `key-notation` holds it to those two.

## Where this lives

`packages/ui/src/logic/key-hints.ts`; the components R-132 names; signature `key-notation`; signature `key-written-out` (`formatKeys` given a key written out, review F1 of 5ba686f); `docs/architecture.md` §1's keyboard row.

### Amendment, 2026-10-26 (by owner's delegation, D78)

Decision 3, after [UI-86]: the notation path gives nothing while key glyphs are hidden (after a touch), so it is two hooks. `useKeyNotation()` (a question's choice keys, `ConfirmDialog.vue`) follows the glyphs; `useHelpKeys()` (help content's `{keys:…}`, `HelpText.vue`) always shows them, Help's pages being a reference to the keys. Signatures `key-notation` and `help-keys` hold each to its owner (review F1 and F2 of 274add6).
