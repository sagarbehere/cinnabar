# Scoped review, 2026-10-26, second (ADR 170)

Reviewed up to: `c119138`

This review covers 2d127b5..c119138, 19 commits. They are: the fixes for R-274–R-280 and their review fixes (the toast hosted by a modal that stays open, `toast-host.ts`, D76; the entry row moved to its level when what it follows leaves, [CMD-29]; `shownBox` and the completion list placed again as the visual viewport moves; Settings' phone screens taking the focus; `listCursor`'s `renaming`; `typingOverlayOpen` as the one name; `SETTINGS_PHONE_SCREENS`; `--fab-room` and `--toast-gap`); the long-press menus ([UI-83], [UI-26], D77: `state.menu` for every menu, `menuView`, `runViewMenu`, `commandsOn`, the phone's row items, B-67); no key glyphs after a touch ([UI-86], D78: `glyphsAfter`, `input-mode.ts`, `keyOfFor`'s gate, `KEY_NOTATION`/`useHelpKeys`, the dialogs' `<kbd v-if>`, the drag's hint); and B-70's task screen (`.field-value`, `.press-around`, the tags', links' and yes/no box's press areas, `smallTargets` measuring from inside the border). Ids continue from [2026-10-26-scoped-review.md](2026-10-26-scoped-review.md). I checked its R-274–R-280 here, and all are fixed: no `holdsFocus`, `shownViewport`, `SETTINGS_OVER` or `renaming` flag is left anywhere, and `--fab-room` is the one expression of the +'s room (`tokens.css:63`). B-67 left the backlog with the commit that did it (0972351). One backlog entry was half-closed without being updated: R-283. B-36, B-46, B-69, B-70 and B-73 aren't reported again. The unit tests of the touched modules pass (8 files, 72 tests). No end-to-end test was run.

## Findings

#### R-281 Whether key glyphs show is asked in four ways: two gates in a row, a third in the drag, and components that probe a key's text
- **Severity:** debt. [UI-86] made "glyphs shown" a fact (`input-mode.ts`'s `shown`), and the range reads it in four forms. ADR 173's amendment says the formatters are gated "at the source". The source is not one place, so the next surface that shows a key has to pick one of the four forms.
- **Evidence:**
  - Gate 1: `apps/app/src/store.ts:101`. The store's `keyOf` returns nothing while `o.keyGlyphs()` is false.
  - Gate 2: `packages/ui/src/logic/key-hints.ts:211-214`. `keyOfFor` returns nothing while `shown()` is false. App.vue builds it from gate 1 and the same fact (`App.vue:53`, `keyOfFor((id) => store.value?.keyOf(id), platform, keyGlyphs.shown)`), so a command's key is gated twice. Only the `keys:` branch needs gate 2.
  - Gate 3: `apps/app/src/drag.ts:19, 128, 135`. `DragDeps` takes both `keyOf` (already gated) and `keyGlyphs`. The cancel key is formatted with `formatKeys` directly and gated by hand, beside the store's formatter. The `keyboard:` line is gated by hand, because a gated `keyOf` would leave it as "keyboard:    ".
  - Probes: `ChipChooser.vue:33` (`keyText(CHIP_KEYS.earlier) ? … : undefined`) and `TaskList.vue:323` (`!!keyText(ENTRY_ROW_KEYS.finish)`) learn whether glyphs show by whether one key formats. That is a proxy: a key with no text on some platform would hide the whole hint, and the reader can't tell this is the [UI-86] fact.
- **Canonical:** one gated formatter and one readable fact. The store owns `keyText(idOrKeys)`, gated once. It formats a command id through the registry and a `keys:` notation through `formatKeys`, as `keyOfFor` does now. App.vue provides `KEY_OF` from it, and `keyOfFor` loses its `shown` argument. The drag formats its cancel key through it (`keyOf(\`keys:${DRAG_KEYS.cancel.keys[0]}\`)`) and drops `keyGlyphs` from `DragDeps`. A hint made only of keys (the drag's `keyboard:` line, the chip chooser's tooltip, the entry row's hint) asks the fact by name: in ui, a `useKeyGlyphs()` injected beside `KEY_OF`; in the store, `o.keyGlyphs`. It doesn't probe a key.
- **Steps:** move the `keys:` branch into the store's formatter. Provide `KEY_GLYPHS` (the `shown` getter) and add `useKeyGlyphs()` to `key-hints.ts`. Replace the two probes and the drag's two gates. Drop `formatKeys` from `drag.ts` and `App.vue` (Help's `KEY_NOTATION` keeps its own, ungated, by design). Keep `key-hints.test.ts`'s [UI-86] cases, moved to the store's formatter, and `drag.test.ts`'s.
- **Spec/ADR:** none. ADR 173's amendment says where the gate is; update its list to the one formatter.
- **Guard:** the `key-written-out` signature already covers `formatKeys`. Extend its allowed files so `drag.ts` can't format a key itself (the store and `key-hints.ts` only, Help's provider in App.vue with a reasoned exception). The probes are for the reviewer.
- **Status:** done (dd7a7f0a) (recorded by R-341)

#### R-282 A button drawn as text is written three more times beside the new `.field-value`, two of them given B-70's press size by hand
- **Severity:** minor (priority 1: a shared look whose class came in this range, with copies left beside it in the same file).
- **Evidence:** `.field-value` (`packages/ui/src/styles/app.css:350`) is the shared reset of a button drawn as text: `padding: 0; border: 0; background: none; font: inherit; cursor: pointer`, plus `min-height: var(--press-min)`. In `DetailPane.vue`, the same commit's B-70 work left two hand-rolled copies of that reset: `.tag` (`:195-205`) and `.link` (`:231-243`). Each had `min-height: var(--press-min)` added by hand, and they differ from `.field-value` only in colour (`--acc`) and, for `.link`, type. `JoinHint.vue:22-29` `.link` is a third copy (accent colour, no press size: suspicion that it falls short on the phone; it shows on the views screen, but I didn't measure it). Also, `.add-tag`'s margin (`DetailPane.vue:213`, `(var(--press-min) - 18px) / 2 - 6px`) writes the +'s drawn size (its 14px icon plus 2px padding each side) and `.tags`' gap (`:192`, `6px`) again as literals. A change to either moves the press area onto the tag before it, and nothing would notice.
- **Canonical:** one class for a button drawn as text, in `app.css`: `.field-value`, with an accent variant (`.field-value.link-look`, or a sibling `.text-button` that `.field-value` composes), which sets the colour alone. `.tag` and both `.link`s take it and keep only their type. `.add-tag`'s offset is read from named custom properties declared once beside it (`--tags-gap`, `--add-tag-size`), which `.tags`' `gap` and the +'s box read too.
- **Steps:** add the variant. Move `.tag`, `.link` and JoinHint's `.link` onto it. Name the two lengths. Run `phone-task-screen.spec.ts`'s `smallTargets` and add the views screen's JoinHint to a phone test's check.
- **Spec/ADR:** none.
- **Guard:** none worth building now (no stylelint rule sees a reset block). This is for the reviewer.
- **Status:** done (e90deee3) (recorded by R-341)

#### R-283 B-46's first note was fixed in this range, and the backlog still lists it
- **Severity:** minor (backlog accuracy: the backlog is the one place for work not yet done, lesson 13).
- **Evidence:** B-46 (`docs/backlog.md`) says "a pseudo-element's offsets are applied to the control's border box, though they are measured from its padding box (wrong for a bordered control; none today)". ca1e88e (review F2 of 1a8a62f) fixed exactly that: `tests/e2e/support/phone.ts:32-41` now places the pseudo-element inside the border, and `touch-targets.spec.ts:41-49` has the case 'widened from inside its border'. A bordered control now has one (the task screen's `.press-around` checkbox). ca1e88e's message doesn't name B-46, and the entry wasn't changed. Its second note (a `label for` beside its field, `PRESSED`) is still open.
- **Canonical:** the entry keeps only what is left. The commit that changes it names B-46.
- **Steps:** cut B-46 down to its `label[for]` note, citing ca1e88e for the first.
- **Spec/ADR:** none.
- **Guard:** for the reviewer. A fix that matches a backlog entry's words should name the entry. `deferralProblem` checks deferrals, not closures, and a new check would need the owner's yes (rule 11).
- **Status:** done (e90deee3) (recorded by R-341)

#### R-284 The phone test of the toast's height writes the +'s tokens as numbers
- **Severity:** minor (priority 4: repeated literals; priority 6).
- **Evidence:** `tests/e2e/phone-sheets.spec.ts:107` has `const overPlus = 56 + 2 * 16; // … (\`--fab-room\`)`. That is `--fab-size` and `--fab-gap` (`tokens.css:61-63`) written again, and `:108` and `:110` expect exact pixel sums from it. A change to the +'s size fails this test, though the behaviour [UI-88] promises (the toast never over the +) still holds. Meanwhile `phone-quick-add.spec.ts:117-121` checks that behaviour directly, by boxes. Other phone tests read a token from the page instead (`support/phone.ts:26` `--hit-min`, `phone.spec.ts:64` `--indent`).
- **Canonical:** a test checks the promise (the toast's box ends above the +'s, as `phone-quick-add.spec.ts:121` does), or reads the length from the page (the + element's `getBoundingClientRect()`, or the computed `--fab-room`). It never writes the token again.
- **Steps:** replace `overPlus` with the +'s top measured on the page, or with the box comparison. Keep the keyboard-inset half (`336px` is the test's own input, set at `:109`).
- **Spec/ADR:** none.
- **Guard:** for the reviewer (`e2e-wait-literal` covers waits only).
- **Status:** done (e90deee3) (recorded by R-341)

#### R-285 Two places find "the selected item of a Settings list" by the same selector
- **Severity:** minor (priority 1 for a UI concept: R-276's fix copied the owner's lookup instead of asking it).
- **Evidence:** `SettingsList.vue:15-19` focuses its selected item by `nav.querySelector('[aria-current="true"]')`, the mark `SettingsItem` owns. R-276's watch in `SettingsScreen.vue:91-97` finds the same item from outside, as `'.settings-list [aria-current="true"]'`, which depends on SettingsList's root class and SettingsItem's attribute. It finds the back control as `'.phone-top .bar-button'`, which is BarBack's class (`BarBack.vue:15`). If either child's markup is renamed, the focus silently goes nowhere (`?.focus()`). Only the phone's keyboard test (`phone-settings.spec.ts`) would notice.
- **Canonical:** the component that draws an element focuses it. SettingsList exposes `focusSelected()` (its watch calls it too), or focuses its selected item itself when `part()` becomes `'list'` on the phone. BarBack (or the `phone-top` header) gets a template ref that SettingsScreen focuses. SettingsScreen keeps the decision (deeper or back) and loses the selectors.
- **Steps:** add the exposed method or the `part()` watch to SettingsList, and a ref to the header's BarBack. Replace the `at` selector chain. The R-276 phone test holds the behaviour.
- **Spec/ADR:** none.
- **Guard:** the existing phone test. The coupling itself is for the reviewer.
- **Status:** done (cfab4baf, 09d2d246) (recorded by R-341)

#### R-286 The completion list's viewport following is twenty lines of window listeners in a component, a second subscription beside `followKeyboard`
- **Severity:** minor (§2: a component's logic beyond a few lines goes to a tested `.ts` module).
- **Evidence:** `EntryField.vue:172-190` subscribes, while the list is open, to `visualViewport`'s `resize` and `scroll`, the window's `resize`, and a capturing window `scroll` that skips the list's own scroll. It cleans each one up by hand. `apps/app/src/keyboard.ts:12-18` (`followKeyboard`) already subscribes to the same two `visualViewport` events, for `--keyboard-inset`. The two can come to disagree about what "the viewport moved" means, for example if one of them later adds `orientationchange` or debounces. Only an end-to-end test (`phone-quick-add.spec.ts:143-165`) covers EntryField's subscription. The skip-the-list's-own-scroll rule, a branch, has no test.
- **Canonical:** one module in `packages/ui/src/logic` (beside `shownBox` in `keyboard-inset.ts`) that tells a listener when what is shown moves: `followShown(win, onMove, { ignore })`, returning its cleanup. `followKeyboard` and EntryField both use it. Unit tests cover its events and the ignored scroll.
- **Steps:** extract the listener set with its `ignore` element. Have `followKeyboard` call it. EntryField's watch becomes one call and its cleanup. Add unit tests with a fake window.
- **Spec/ADR:** none.
- **Guard:** the unit tests. The extraction is for the reviewer.
- **Status:** done (774e2899) (recorded by R-341)
