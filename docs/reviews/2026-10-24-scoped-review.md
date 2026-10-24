# Scoped review, 2026-10-24 (ADR 170)

Reviewed up to: `d4ac2d6`

This review covers 1cf62f6..d4ac2d6, 16 commits. They are the fixes for R-253–R-258; S1b, the phone's Back (ADR 172 decision 3, D67: `phone-history.ts`, `history.ts`, `app.back`, a task's screen's "‹" and "⋯", `state.menu`, ContextMenu's `open`), with its review fixes and the right-click regression (B-69); the phone's sizes (ADR 172 decision 4, D68: `markRoot`, `[data-arrangement='phone']`, `--type-10`/`--type-11`, the field floor); and ADR 184's first unit (D69: `TEXT_SIZE`, `TEXT_SIZES`, `--title-size`/`--title-scale`, `startTextSize`, *Larger text* and *Smaller text*, the list's measured heights), with its review fixes and the layout tests at the default size. Ids continue from [2026-10-23-scoped-review-3.md](2026-10-23-scoped-review-3.md). Its R-253–R-258 are all fixed, as checked here. R-253: `shownScreen` is read by `pinTarget`, the context's `list`, `takesKey`, `runKey`'s `screenTakes` and `focusList`; the extend commands are `onlyWhen(hasList)`; the store's two checks are gone; the registry-built tests are in `phone-stack.test.ts`. R-253 has one leftover instance, R-262. R-254: `ExportFirstButton.vue` and its story. R-255: `withFatal` and `reasonOf`, every `problems.value` assignment through `errors.ts`. R-256: `typingOverlay` and `inTaskList`. R-257: B-21 and `storage.ts:51` rewritten. R-258: the `arch.test.ts` block removed, the owner map's rows left to `ownerProblems` (`outsideRows`), and `namedDocs` parsing CLAUDE.md. No test was run. The working tree holds the author's uncommitted next unit (the text-size panel); this review read `HEAD` only.

## Findings

#### R-259 At text sizes 13 and 14 a phone row is 40px and 43px tall, under the 44px press area [UI-32], [UI-94] and ADR 184 decision 3 promise "at any size"
- **Severity:** debt (a spec promise the range made false, reachable now: *Smaller text* from the palette, three or four times).
- **Evidence:**
  - `packages/ui/tokens.css:61`: `--row-h-phone: round(46px * var(--title-scale), 1px)`, which `[data-arrangement='phone']` gives `--row-h` (`:139-140`). At `--title-size` 13 that is round(39.9) = 40px, and at 14 it is round(42.9) = 43px. `TaskRow.vue`'s `.row` has `min-height: var(--row-h)`, and its cells have `height: var(--row-h)`. A row is pressed by a finger on the phone: a tap opens the task's screen ([UI-84]).
  - [UI-94] (`docs/spec/ui.md:80`): "no press area on the phone is smaller than 44px at any size ([UI-32])". ADR 184 decision 3: "a control's press area is never smaller than 44px on the phone, at any size". [UI-24] (`ui.md:120`) now says its 46px is at a 15px title and scales.
  - D68 checked that the field floor holds at 13px, and the handoff says so (`docs/progress.md`, Next 1). Nobody checked the press-area floor. `smallTargets` (`tests/e2e/support/phone.ts`, the [UI-32] check each phone screen's test runs) runs only at the default size, 17px, where a row is 52px.
- **Canonical:** the floor is in the token, as the field floor is a `max(…)` on its roles: `--row-h-phone: max(round(46px * var(--title-scale), 1px), var(--hit-min))`. Then [UI-24]'s "at least 46px" reads "scaled, never under 44px". Any other phone length a finger presses that the range scales gets the same floor. Today only the rows: the type steps aren't press areas.
- **Steps:** floor the token; add a sentence to [UI-24]; check the virtualizer's estimate (it reads `--row-h`, so it follows).
- **Spec/ADR:** [UI-24]'s wording; ADR 184 already says it.
- **Guard:** a `design.test.ts` case built from the range, evaluating each phone length token that holds a press area at `TEXT_SIZES.min` and `TEXT_SIZES.max` against `--hit-min`. Or `phone.spec.ts` runs `smallTargets` once at `TEXT_SIZES.min`, where the class actually shows.
- **Status:** fixed

#### R-260 The phone's 16px field floor is applied to whole text roles, so it also raises task titles, controls, links and toasts. At 13–15px a phone's titles are drawn at 16px while the setting says otherwise
- **Severity:** debt (a contradiction between [UI-94] and what is drawn; D68 named the roles "the roles fields take their text from" but not the rest of what they size).
- **Evidence:**
  - `packages/ui/tokens.css:145-146`: on the phone, `--text-ui: max(var(--type-5), var(--field-text-min))` and `--text-body: max(var(--type-6), var(--field-text-min))`. The roles' own comments say what else they size: `--text-ui` is "controls, the sidebar's links, fields, toasts", and `--text-body` is "the page's text: task titles, text boxes, list items".
  - A row's title is `--text-body` (`packages/ui/src/components/TaskRow.vue:154`), and a row is no field on the phone ("nothing is edited in a row on the phone", [UI-84]). At a text size of 13, 14 or 15, `--type-6` is 13, 14 or 15px, but the phone draws the titles at 16px. Rows still shrink (R-259), and so do the roles that aren't floored. `--text-ui` is floored at 16 from a title size of 16 down.
  - [UI-94] defines the setting as "the size of a task's title, shown in pixels". On the phone, *Smaller text* below 16 changes the number and the rows' heights, but not the titles. The only test of the steps (`tests/e2e/settings.spec.ts`, "[CMD-54] [UI-94] Larger text and Smaller text…") runs on the desktop.
- **Canonical:** the floor goes on what [UI-32] names, a field's text: a field role (for example `--text-field`, and a smaller one if a field uses `--text-ui`'s step) that every input, textarea and contenteditable field names. That role alone takes `max(<step>, var(--field-text-min))` on the phone. The other roles scale freely. **Open question for the owner**, if the floor on all text is what he wants: then [UI-94] says the phone's titles never go under 16px, and the slider's useful range on the phone is 16–24.
- **Steps:** add the field role or roles; move the fields to them (`EntryField.vue`, `DetailPane.vue`'s title, the editors' and dialogs' inputs, `SyncDialog.vue`'s phrase, which already has its own `--text-phrase`); remove the floor from `--text-ui` and `--text-body`; `design.test.ts`'s allowed `max(…)` form then applies to the field roles only.
- **Spec/ADR:** none for the canonical fix (D68's record changes); a [UI-94] sentence if the owner keeps the floor on all text.
- **Guard:** `design.test.ts` allows the `max(…, var(--field-text-min))` form only on roles named `--text-field*`. The [UI-32] field guard (`smallFieldText`) runs once at `TEXT_SIZES.min`, so a field on another role shows up there.
- **Status:** fixed

#### R-261 The list's row guesses follow the text size only, through a prop that exists to be watched, though the phone's arrangement now changes `--row-h` too
- **Severity:** minor (the same class as review F1 of c6e9782, fixed for one of its two causes).
- **Evidence:**
  - `packages/ui/src/components/TaskList.vue:100` reads `estimated` from `--row-h` and `--heading-h` once. `:111-115` reads it again, and `measure()`s, only when `props.textSize` changes. That prop (`:24`, passed at `apps/app/src/App.vue:345` as `store.textSize.value`) is read by nothing else.
  - Since ec9885f, `[data-arrangement='phone']` sets `--row-h: var(--row-h-phone)` (`tokens.css:139-140`), and `markRoot` flips the attribute on the query's `change` (`apps/app/src/arrangement.ts:27-28`). A window or an iPad split view crossing 600px changes every row's height, by 43px → 52px at the default, with no new guess. That is the scroll height error `tests/e2e/large-list.spec.ts`'s new [UI-94] test checks for the text size (at 10,000 tasks, rows not yet drawn keep the old guess).
- **Canonical:** the list re-reads its guesses when the drawn `--row-h` changes, whatever changed it. For example, a hidden probe of `height: var(--row-h)` that the list's own ResizeObserver path watches, or one `rowMetrics` signal from the app derived from both causes (the text size and `state.phone`). The `textSize` prop goes.
- **Steps:** replace the prop's watch; extend the large-list test, or add one that resizes across `--phone-max-width`.
- **Spec/ADR:** none.
- **Guard:** the e2e test above, for the arrangement as for the text size.
- **Status:** fixed

#### R-262 "The list came back" is still decided from `state.screen` in App.vue, twice, beside R-253's `shown`
- **Severity:** minor (a half-fixed R-253: `focusList` asks `shown`, but what calls it doesn't).
- **Evidence:**
  - `apps/app/src/App.vue:53-54` (a control, `RUN_COMMAND`) and `:91-92` (a key, `screenKey`) each write `const from = s.state.screen; … from !== 'list' && s.state.screen === 'list' ? focusList() : undefined`. `:155-157` is a third trigger, for the Trash (`screen === 'trash'`).
  - On the phone the views screen has `state.screen === 'list'` (R-253), so a control or key that takes the views screen to the list doesn't count as bringing the list back. The `viewId` watch (`:147-153`) covers a different view opened, but not the same view opened again (the app opens on the last view, so *Show views* and then a tap on that view), and not the list brought forward by the entry row's or the quick filter's watch (`phone-stack.ts`).
- **Canonical:** one trigger reading R-253's fact. A watch on `store.shown` that focuses the list or the Trash whenever it becomes `'list'` or `'trash'` replaces the two `.then` comparisons and the Trash's watch. `closeScreen` (`:159-162`) keeps its own call, or is covered by the same watch.
- **Steps:** add the watch; remove the comparisons at `:53-54`, `:91-92` and the watch at `:155-157`.
- **Spec/ADR:** none.
- **Guard:** the reviewer. A grep signature on `state.screen === 'list'` in `App.vue` would also hold it.
- **Status:** fixed

#### R-263 A device preference applied on the root is written twice: `startTheme` and `startTextSize`, their in-memory stand-ins and their option types, and the two `set`s write in opposite orders
- **Severity:** minor (two copies, made in this range; a third device preference would be a third).
- **Evidence:**
  - `packages/ui/src/logic/text-size.ts:12-38` repeats `packages/ui/src/logic/theme.ts:33-58` step for step: `kept()` from `readLocal(…) ?? fallback`, a `shallowRef`, `apply()`, a reactive getter, `set`, and `follow` (ADR 167). The two `set`s differ. The theme's sets the ref, then writes (`theme.ts:46-48`), so a failed write leaves the window showing what wasn't kept. The text size's writes first (`text-size.ts:25-27`). One of the two orders is wrong, and nothing chose between them.
  - `apps/app/src/state/testing.ts:35-38` (`memoryTheme`) and `:41-44` (`memoryTextSize`) are two hand-made stand-ins for the same shape. Meanwhile `sync.test.ts`'s new [UI-94] test uses the real `startTextSize` over `createMemoryLocalState`, which needs no DOM.
  - `AppOptions`' `theme` and `textSize` (`apps/app/src/store.ts:52-54`) are one shape written twice. `followDevice` (`:307`) and `deviceShown` (`:317`) list each preference by hand.
- **Canonical:** one `startDeviceValue<T>(host apply, local, value: LocalValue<T>, fallback)` in `packages/ui/src/logic`, returning `{ value, set, follow }` with one chosen order (write, then show, as the text size does). `startTheme` wraps it with its system listener, and `startTextSize` is a call of it. The test store builds both from it over its memory `LocalState`, and the stand-ins go. `AppOptions` names the shape once.
- **Steps:** extract; move both; delete `memoryTheme` and `memoryTextSize`; `design.test.ts`'s two describe blocks stay as the behaviour's tests.
- **Spec/ADR:** none.
- **Guard:** the type (one `DeviceValue<T>` interface that `AppOptions` uses); the reviewer.
- **Status:** fixed

#### R-264 The phone's top-bar controls are written in two headers, sized differently, and the view's "⋯" ([UI-24]) and Settings' screens ([UI-87]) are still to come
- **Severity:** minor.
- **Evidence:**
  - `packages/ui/src/components/ViewHeader.vue:23` ("‹ Views", `view.showViews`), styled at `:45-51`: `min-height: var(--hit-min)`, `padding: 0 var(--row-pad)`, `color: var(--acc)`, `font-size: var(--text-body)`.
  - `packages/ui/src/components/PaneHeader.vue:33` ("‹", `app.back`) and `:35-37` ("⋯", which opens its `ContextMenu` by a synthetic right-click, `openMenu`), styled at `:51-56`: `min-width` and `min-height: var(--hit-min)`, `color: var(--acc)`, `font-size: var(--text-heading)`. The comment says "touch targets, as the view's ‹ Views ([UI-24])", but the glyph is drawn at another role, and the press area is held on another axis.
  - [UI-24]'s view "⋯" (the view's menu) and [UI-87]'s Settings sections as screens each need the same "‹" and "⋯". As things stand, each would copy one of the two.
- **Canonical:** one component for the phone's bar buttons: a back control taking its command and label, and a "⋯" taking its menu's items, `open` and events. It holds the press area, the colour and the size once. Both headers use it, and so does every later screen.
- **Steps:** extract it, with a story at 390px; use it in both headers; the two snapshots change.
- **Spec/ADR:** none.
- **Guard:** the reviewer.
- **Status:** fixed

#### R-265 ADR 184's "Where this lives" and a storage comment describe what the range didn't build
- **Severity:** minor.
- **Evidence:**
  - `docs/adr/184-text-size.md:22`: core holds "the setting's value, its default per arrangement". Decision 4 and `TEXT_SIZES.default` (`packages/core/src/commands/text-size.ts:5`) give one default on every device. The same line places "applying it on the root" in `apps/app/src/state/`, but it is `packages/ui/src/logic/text-size.ts` (the ADR's "As built" says so, but the line it corrects still stands).
  - `apps/app/src/storage.ts:50`: a join carries "its name and theme, `carryDeviceState`". It now carries the text size too (`DEVICE_STATE`, derived), as `local-state.ts`'s own comment was updated to say.
- **Canonical:** the "Where this lives" line says what is built (the "As built" section can then shrink to the reasons); the comment names "this device's own values" rather than listing them, so the next value doesn't stale it.
- **Steps:** two text edits.
- **Spec/ADR:** the ADR edit itself.
- **Guard:** the reviewer.
- **Status:** fixed
