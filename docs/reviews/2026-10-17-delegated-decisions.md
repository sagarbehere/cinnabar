# Decisions taken under the owner's delegation (2026-10-17)

On 2026-10-17 the owner asked me to finish the 2026-10-16 review's findings on my own: "I normally go with your recommendations, so that's what you should do … make sure your recommendations are based on what is architecturally clean and elegant, rather than less work or quick fixes. No hacks. Document any questions you would have normally asked me, what the answer options are, and which one you picked and why."

Each entry below is a question I would have asked. An ADR written for one says "accepted (by owner's delegation, 2026-10-17)" and points here. The owner reviews them later; any of them can be reopened.

Read by the owner: D10–D12 on 2026-10-18 ("D10–D12 are fine").

---

## D1. R-60: where plain character order lives

- **Question:** the review proposed exporting `ordinal` from core's `ordering.ts`. `json.ts` (`canonicalJson`) needs it too, and `ordering.ts` imports `tx.ts`, which imports `json.ts`: a module cycle, which the dependency rules refuse.
- **Options:** (a) `ordinal` in filter, its own module `text-order.ts`, the lowest layer every package can import; (b) keep it in `ordering.ts` and leave `canonicalJson` with its own copy; (c) a new core module just for it.
- **Picked (a):** one copy for every package (filter, core, and ui if it ever needs one), no cycle, no exception; filter already holds the other pure value rules. (b) leaves the duplicate the finding is about; (c) puts a pure rule above the layer that could use it.

## D2. R-60: where "No value" goes in a date grouping

- **Question:** [VIEW-18] didn't say where the group of tasks without the date goes; both code paths put it first.
- **Options:** (a) first, as built; (b) last.
- **Picked (a):** it is what every user has seen so far; changing it is a visible design choice for the owner, not part of a refactor. The spec now says it.

## D3. R-94: does an edit check the key too?

- **Question:** the review said `updateProperty` should ask `propertyDefProblem` of the edited definition. That check starts with the key, so editing the name of a property flagged for its key ([PROP-22], editable today) would be refused.
- **Options:** (a) split the check into the key's and the parts', the parts' checking only the parts given, and have an edit ask it of what it writes; (b) the whole check of the edited definition, refusing every edit of a flagged property (or one with a blank name from sync) until that is fixed; (c) keep the two hand-written checks.
- **Picked (a):** each write checks exactly what it stores, through one shared rule per part, so a rule added to a part applies to create, import and edit alike, and an edit never refuses a value it leaves alone; (b) would change [PROP-22]'s behaviour for no gain (my first version checked the rest of the edited definition; the review caught that it refused a chip toggle on a blank-named property), (c) is the finding.

## D4. R-119: the order of a view's sort fields

- **Question:** the editor offered the sort fields in a hand-written order (the dates, then title, status, created, updated, completed). Derived from the catalogue, the order has to come from somewhere.
- **Options:** (a) a `sortRank` on each sortable entry, keeping today's order; (b) "the dates first, then the catalogue's order", which moves "Completed" before "Created" and "Updated"; (c) reorder the catalogue, which also moves fields in the Builder's list.
- **Picked (a):** the order is a presentation choice the owner made and saw; a rank says it once, in the catalogue, without changing what anyone sees. (b) and (c) would change two menus as a side effect of a refactor.

## D5. ADR 132: the details of shared looks and layers that Q53–Q56 didn't settle

- **Question:** the owner answered Q53–Q56 (a destroying "Empty trash", Reka's `VisuallyHidden`, the two drifted looks, a toast below a modal). Not asked: which looks become classes and which components, what the layers are called and their order beyond the toast and the modal, and the guards.
- **Options:** (a) the review's Canonical as it stands: the eleven classes, four components (`ScreenHeader`, `PaneHeader`, `SettingsItem`, `ConditionRow`), named layers in [CMD-28]'s order with the storage banner above the modal and the drag above everything, fingerprint and `z-index` guards; (b) classes only, no components (repeated markup stays, with `aria-current` written by each caller); (c) fewer classes, folding only the drifted looks.
- **Picked (a):** each copy is how a drift happened, and repeated markup carrying an accessibility attribute (`aria-current`) is a rule a caller can forget, which a component owns once. The banner stays above the modal as it is today (a storage fault is the one thing that must show over everything); dragging can't start while a modal is open, so its layers are topmost without a conflict.

## D6. R-65: Q54's choice doesn't hold (a reversal of an owner answer)

- **Question:** Q54 chose Reka's `VisuallyHidden` for text that screen readers read but nobody sees, on the premise that it "takes `id` and `aria-live`". Reading its source (`node_modules/reka-ui/dist/VisuallyHidden/VisuallyHidden.js`): both of its modes, `focusable` (the default) and `fully-hidden`, put `aria-hidden="true"` on the element. That suits its own job (hiding a form input that mirrors a control) but silences a chip's spoken label and the entry row's live regions. The two dialogs used it around their titles, which works only because a dialog's name comes through `aria-labelledby`, which reads hidden text.
- **Options:** (a) as chosen, Reka's component, with `aria-hidden="false"` passed over its own (a hack against the library); (b) Q54's other option, one `.visually-hidden` class in `app.css` with the full rule (Tailwind's `sr-only` set), used everywhere, the dialogs' titles included; (c) a small component of our own wrapping the class.
- **Picked (b):** it is the only option that is correct for screen readers without fighting a library, and one class is one way. (c) adds a component for a span, Q54's own objection to (a). **This reverses the owner's answer to Q54 on a fact the question got wrong.** Confirmed by the owner, 2026-10-17, in conversation.

## D7. R-64: the combobox's popover gains the popovers' shadow

- **Question:** the view editor's "+ Add" popover (`.pk-popover`) drew its own surface without the shadow every other popover has (the right-click menu, the completion list). Folding it into `.popover` gives it the shadow; keeping it shadowless needs a second surface.
- **Options:** (a) the shared `.popover`, with its own width and no padding (the combobox fills it), so it gains the shadow; (b) keep it as it was, an exception to the shared look.
- **Picked (a):** a popover that floats over the page looks like the others; the missing shadow was a drift, as Q55's two were. No snapshot shows the popover open, so nothing recorded changes; it is visible in the app.

## D8. R-64: the primary button's two drifts, and where a destroying control's red is drawn

- **Question:** Settings → Properties' default buttons ("Rename anyway", "Change type"/"Convert values") drew the accent fill with text in `--pane` and no bold, where the question's default and the view editor's Save use `--bg` and 600. And the red of a destroying `CommandButton` was written by each parent (BulkPane, the Trash).
- **Options:** (a) one `.button-primary` (the majority look), so the Properties buttons turn bold; the red drawn by `CommandButton` itself (`command-danger`, in its own scoped style); (b) keep the Properties look as an exception; (c) put the red in `app.css` as ADR 132 first said.
- **Picked (a):** one look for "the default action" everywhere. For the red, (c) doesn't work: a parent's scoped rule for its buttons' colour outranks any shared class (the strict snapshots showed "Delete 3 tasks" losing its red), so the component that applies the class draws it, at `button.` specificity; ADR 104 already makes `CommandButton` the one place that knows a command is destroying. The same specificity is why each component's rule for its plain buttons now reads `:not(.button-primary)` and names no `font` or `border` shorthand.

## D9. R-81: the signature the review proposed for a control run from `App.vue`

- **Question:** the review proposed "a signature for a component event wired in App.vue to `store.run(`". After the three controls became `CommandButton`s, what is left in `App.vue` with a bare command id is two right-click menus (`@command`, the item a `ContextMenu` chose) and a gesture (`@open-selection`, a double-click while several rows are selected); the rest pass arguments an editor typed.
- **Options:** (a) no signature: the rule lives in the owner map (ADR 101 decision 1, widened) and the review checklist's "one way per job"; (b) a signature with exceptions for the menus and the gesture.
- **Picked (a):** a pattern that needs three of its five hits excused is the wrong rule (ADR 046's "three exceptions" sign); what makes a control is the component, which the `CommandButton` rule names.

## D10. R-88: where ui's two test-only modules go

- **Question:** `packages/ui/src/logic/contrast.ts` and `fake-timers.ts` are loaded only by tests but sit among product modules, so the layer rules count them as product code. The review proposed naming test helpers `*.testing.ts` and teaching the rules that name.
- **Options:** (a) fold both into ui's existing `packages/ui/src/testing.ts`, which `TEST_SUPPORT` already names (`packages/*/src/testing.ts`), as core's and filter's are; (b) a new pattern `**/*.testing.ts` in `TEST_SUPPORT` and two renamed files.
- **Picked (a):** one test-support module per package is the shape the other packages have, and it needs no new rule; (b) adds a second naming convention for the same thing. Both helpers are pure (no Node imports), so the story that loads `testing.ts` still builds.

## D11. R-121: what the eleven floating promises become

- **Question:** Q67 chose to remove the eleven now. Most are `void nextTick(...)` in components, a watcher's `void focusList()`, the drop's `void s.endDrag().then(focusList)` in a pointer listener, and two `void run(...)` in storage's Node setup. "Awaited" alone moves each into a handler whose promise someone must still take: Vue takes a handler's or a watcher's (and logs a rejection), but the keymap's dispatcher dropped what a key's handler returned, and nothing takes a DOM listener's.
- **Options:** (a) each returns or awaits its promise where something takes it; the dispatcher reports a rejected promise through a reporter the app gives `createKeyScopes` (the store's problem toast, [UI-73]); the pointer listeners catch into the same; storage's two Evolu fibers keep `void` as a reasoned exception (Evolu's documented pattern: its Run supervises the fiber and reports a defect); (b) await each and leave the dispatcher and the listeners as they were (the lint passes, a rejection is still dropped); (c) also set Vue's `app.config.errorHandler` to the toast.
- **Picked (a):** every rejection now reaches something that reports it, which is the point of the rule; (b) satisfies the lint without its purpose; (c) would turn Vue's console log of a component's failure into a toast for things no person can act on, a choice about what the app shows that I left as it is. The two Evolu exceptions follow the library's own entries; a third would be a sign the rule needs changing.

## D12. R-89 (Q64): the details of docs:check's link rules (ADR 133)

- **Question:** Q64 chose "yes, both checks" (ADR back-links and the owner map's paths). Not settled: what counts as naming an ADR back, which paths are checked, and which ADRs.
- **Options:** (a) a back-link is the amending ADR's number anywhere in the Status line and the index row's Status column; paths are backticked repo paths in §1 and in the "Where this lives" of accepted, not superseded ADRs; globs and placeholders skipped; (b) a back-link only in the exact form "amended by ADR NNN"; (c) every path in every ADR.
- **Picked (a):** it holds the README's rule as people write it (several forms are in use, "amended by 087, 090, 126" in the index), without rewording a hundred lines; (b) would fail on wording, not on a missing link. A superseded or proposed ADR's paths are its history; checking them, (c), would make the guard rewrite history.


## D13. Review F2 of e9582b0: copying the owner id from a command

- **Question:** *Copy owner id* was a palette command; a command runs as a queued job, after the key or click that asked for it, and WebKit (Safari, the Mac app's webview) refuses a clipboard write outside that handler.
- **Options:** (a) no palette command: *Copy* and a declared key on Settings → Sync (`SYNC_SETTINGS_KEYS`, Mod+C while no text is selected) start the copy in their own handler, as the sync dialog's Copy does; (b) keep the command and special-case it in the runner; (c) keep it and accept that it may fail in WebKit.
- **Picked (a):** the one way that works everywhere, already used for the recovery phrase; the keyboard path is the declared key, listed in Help.

## D14. Review F3 of e9582b0: a skipped change isn't sync stopping

- **Question:** Evolu reports a change it skipped (one not made with this account's key, or too large to send) with the same `Error` status as a failure, though everything else keeps syncing.
- **Options:** (a) its own status, "Change skipped" ("One change couldn’t sync (<type>); everything else does."), amber, shown only while nothing has failed; (b) show nothing for it; (c) read it as a failure, as before.
- **Picked (a):** it is true and it recurs (the relay offers it every round), so the person should be able to see it; it must not claim that sync stopped.

## D15. Review F2 of cb9d9bf: "Last synced" while paused

- **Question:** [UI-76] showed "Last synced …" whenever the device had synced and wasn't synced now; a paused device's connection is closed, and storage then reports nothing syncing, with no time.
- **Options:** (a) the spec exempts *Paused* (and says a closed connection keeps no time); (b) the app remembers the last time it saw and shows it while paused.
- **Picked (a):** the paused words already say what matters ("changes made here are sent when you resume"); (b) adds a second keeper of a time storage owns, for a line few will read.
