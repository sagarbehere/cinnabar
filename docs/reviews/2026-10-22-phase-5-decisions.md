# Phase 5's decisions: the iPhone

The questions Phase 5 can't start without (R-210, CLAUDE.md rule 9: never invent behaviour), each with options, a recommendation and why; then what the phone's spec lacks and what to write. The owner answers here or in conversation; the answers become the spec pass ([UI-24]–[UI-27], [UI-32] rewritten, new IDs) and the ADRs below, before any phone code (ADR 170: guards first).

**Answered (by owner, 2026-10-22, in conversation): every recommendation here, Part 1's and Part 2's, is accepted.** Still open until the owner's iPhone checks (Part 3): Q96's scanner (whether the installed app gets the camera), Q97 (i)'s words, R-208's keyboard, R-206's long-press, Q100's budget.

Written 2026-10-22, at Phase 5's start. Sources: R-204–R-211 (`docs/reviews/2026-10-20-architecture-review.md`), Q91–Q100 (`docs/reviews/2026-10-20-decisions.md`), the iPhone mock (`docs/design/paper-today-iphone.png`), the spec as it stands.

**What the phone is today.** The web app, installed from Safari ([UI-39], ADR 016), opens a desktop window: three fixed columns (248px sidebar, the list, a 408px pane) on a 390px screen, every press a mouse press, every hint a key. The phone mock shows one screen: a view with "‹ Views" at the top left, "⋯" at the top right, the serif title and date, the list, and a floating blue +.

## Part 1: the decisions

### Q91. The phone's screens: the same components rearranged, or their own?

1. **The same components, arranged by the shell.** `AppShell` picks the desktop or the phone arrangement from one width token; on the phone, a stack of full screens (views → a view → a task), held in the app's screen state (`screens.ts` extended). The list, the rows, the pane's contents, Settings and the dialogs are the components that exist, in one column.
   - Pro: one component per concept (rule 1); a fix lands on both; the stories and snapshots cover both at two widths.
   - Con: components must work at 390px and at 1440px; some need a phone variant of their layout (CSS, not a second component).
2. **Phone components of their own over the same `logic/` and core.**
   - Pro: each screen designed freely for touch.
   - Con: two copies of every screen's wiring, which is the duplicate-concept class that made up 15 of the last review's findings.
3. **A separate phone app (its own entry, `apps/phone`).**
   - Con: all of option 2's cost, plus a second build and deploy.

**Recommendation: 1.** **Why:** rule 1 and the review history. Both reviewers who looked recommended it (R-204). The screens differ mostly in arrangement (columns versus a stack), which is the shell's job; where a component's own layout differs, a container query (as TaskList already uses at 560px) keeps it one component.

**Then:** an ADR, "the phone layout": the breakpoint token; the screen stack and how Back works (the "‹" button, the browser's back and the iOS edge swipe, all one action); which screen each desktop surface becomes (Part 2).

### Q92. How the phone is tested

1. **A phone Playwright project that runs every end-to-end test.** About +50% end-to-end time per full run (R-204).
2. **A phone project running the tests tagged for the phone, and phone-width snapshots.** WebKit with an iPhone's size and touch (`devices['iPhone 15']`); tests tagged `@phone` (the phone's own behaviour, plus a smoke test of each screen); a phone-width variant in the visual config for every story that renders on the phone. The chooser (`scripts/test-impact/choose.ts`) learns the third project.
3. **Device checks by hand only.**

**Recommendation: 2, plus a short list of checks by hand on the iPhone at the exit.** **Why:** the behaviour that is the same on both (filters, commands, sync) is already tested at its owning layer and on desktop; running it again at 390px costs time and finds layout problems, which the snapshots find faster. Emulation can't show iOS's own behaviour (the soft keyboard, Safari's storage rules, the camera), so those stay by hand, listed in `docs/phases.md`.

**Then:** an ADR, "the phone's tests", with the project, the tag rule, the snapshot set and the hand checks.

### Q93. What a long-press does

[UI-26] says a long-press starts a drag; a long-press is also how iOS opens a menu ([UI-50]'s row menu), and Reka already opens the menu on a touch long-press, for the selected row rather than the pressed one (R-206).

1. **A long-press opens the row's menu; no drag on the phone in v1.** Every drag result has a command in the menu: *Move to…* (re-nest anywhere, [CMD-11]), *Indent*, *Outdent*, *Move up*/*Move down* (in a manual sort, [CMD-09]), and *Move to view…* (Q103).
   - Pro: iOS's convention (Reminders, Mail, Files); no conflict between a pan, a press and a drag (R-205); the menu's target is the pressed row, as R-206 requires.
   - Con: re-ordering many tasks is slower than dragging.
2. **A long-press starts a drag (the spec as written); the menu opens from a "⋯" on each row or from a swipe.**
   - Pro: quick re-nesting by hand.
   - Con: a drag at 390px across nesting levels is fiddly; scrolling and dragging must be told apart; a "⋯" on every row costs width the titles need.
3. **Both, as iOS does natively: a long-press opens the menu, and moving the finger without lifting turns it into a drag.**
   - Pro: the best of both.
   - Con: the hardest to build on the web (Reka's menu and our drag must hand over mid-gesture), and the hardest to test.

**Recommendation: 1, with drag in the backlog.** **Why:** the menu holds *Delete task*, so it must open for the right row, every time; drag adds the most risk (R-205, R-206) for the least need, since each of its results is a command already. If daily use shows re-ordering by menu is too slow, option 3 is the upgrade, built on the same menu.

### Q102. What swipes do

[UI-26]: swipe right completes, swipe left opens *Move to…*.

1. **As written.** A full swipe right completes (with its Undo toast, [CMD-30]'s kind); a swipe left opens *Move to…*.
2. **Swipe right completes; swipe left reveals two buttons, *Move to…* and *Delete*** (as Mail does).
   - Pro: delete is the commonest list action after complete.
   - Con: a destructive action one swipe away; *Delete* is in the row menu anyway.
3. **No swipes in v1:** the checkbox and the row menu do everything.

**Recommendation: 1.** **Why:** it is already the spec; both actions are frequent; neither destroys anything (completing has Undo, *Move to…* is a picker). A swipe is never the only path: the checkbox completes and the menu has *Move to…* (Q95).

### Q94. Selecting several tasks by touch

1. **A selection mode.** *Select* in the view's "⋯" menu (and the palette) enters it; a tap toggles a task; a bar at the bottom offers *Complete*, *Move to…*, *Delete* and *More* (the bulk pane, [UI-51]); *Done* or Back leaves it. [UI-48] and [UI-74]'s rules are unchanged (`list-cursor.ts`).
   - Pro: Mail's and Files' pattern; a tap means one thing in each mode.
2. **A long-press selects, then taps add.**
   - Con: collides with the long-press menu (Q93).
3. **Not in v1.**
   - Con: the bulk pane and every command on a subset can't be reached on the phone (R-207).

**Recommendation: 1.** **Why:** the only option that keeps every multi-task command reachable without overloading a gesture.

### Q95. Does "every user action has a command and a keyboard path" gain "and a touch path on the phone"?

1. **Yes, with a guard:** a registry test that every command that isn't `keyOnly` is reachable on the phone from a control, a menu or the palette, and every `keyOnly` command (moving the cursor, extending the selection, Esc's order) is on a list with a reason.
2. **No:** the phone is a subset; what isn't there is done on the Mac.

**Recommendation: 1.** **Why:** the palette (Quick find) already reaches most commands, so the gap is small and finite (R-209 lists it); a guard keeps a new command from being desktop-only by accident, which is how the gaps arose.

### Q96. Adding the iPhone to an account: scanning *Add a device*'s code

The code holds `cinnabar-join:1?relay=…&phrase=…` ([UI-80]). The iPhone can't use it today: the camera is off (`Permissions-Policy: camera=()`, [SYNC-22]), the decoder (jsQR) is a dev dependency, and the iOS Camera app can't open a `cinnabar-join:` link in the installed app.

1. **A scanner in the app.** *Join*'s dialog gets *Scan the code*: the camera, a decoder loaded only when asked, the policy changed to `camera=(self)`.
   - Pro: the natural flow (show the code on the Mac, scan it with the phone); ADR 146 promised it for Phase 5.
   - Con: a policy change ([SYNC-22], ADR 147 foresaw it); a decoder in the production bundle, loaded on demand; the camera in an installed web app must be checked on the current iOS.
2. **Paste only:** on the Mac, *Copy* in *Add a device* ([UI-80]), then paste into *Join* on the iPhone through Universal Clipboard; typing the 24 words is the fallback.
   - Pro: nothing to build; works today.
   - Con: needs the same Apple ID and Handoff on both; for anyone else running Cinnabar (open source), only typing 24 words.
3. **The Camera app, with an `https://` code** that opens the app's page with the phrase in the URL fragment.
   - Con: it opens in a Safari tab, whose storage isn't the installed app's (Q97), and puts the recovery phrase in Safari's history. Rejected.

**Recommendation: 1, after a device check that the installed app can use the camera; 2 until it is built, and as the fallback.** **Why:** scanning is how every device is expected to join (ADR 141, ADR 146); paste works only within one Apple account, and the project is meant for anyone to run.

### Q97 (i). An account made in a Safari tab, then installed

Decided in part (ADR 168: Settings → Data names Safari's 7-day rule in a tab). Open: if the Home Screen app's storage is separate from Safari's, should the hint say "turn on sync (or export) before you install, then *Join* from the installed app"?

**Recommendation: as Q97 recommended, worded after the device check.** **The check (the owner, on the iPhone, about 5 minutes):** open the web app in a Safari tab, add a task, add it to the Home Screen, open the installed app: is the task there? That one answer decides whether the hint needs (i)'s words, and whether Phase 5 needs anything more here.

### Q98. Export on the iPhone

The export is a file download (`a.download` on a blob, [EXP-01]), unreliable in an installed iOS web app; [UI-23]'s *Export first* before *Join and replace* depends on it.

1. **The share sheet where the browser offers it** (`navigator.share({ files })`, when `navigator.canShare` accepts the file), the download elsewhere. On the iPhone, *Save to Files*, AirDrop or Mail.
2. **Download only**, and check that it works on the device.
3. **Copy the export's text to the clipboard.**
   - Con: a large account's text is unwieldy; nothing to keep as a file.

**Recommendation: 1.** **Why:** it is iOS's way to hand a file out, and it degrades to today's download where it isn't offered (the Mac app, desktop browsers without it). One owner (`download` in the app's host) chooses; the export's content is unchanged.

### Q100. Measure the read cost on the iPhone before the phone work?

[UI-36]'s budget (a view opens in 150 ms with 10,000 tasks) is an M-series Mac's. Each incoming change runs `maintenance()` and a full refresh with every view's count (R-211).

1. **Yes, first:** in the installed app on the owner's iPhone, with `?seed=large`, time opening a view, a refresh after a change, and start-up; then a phone budget beside [UI-36].
2. **At the exit.**

**Recommendation: 1.** **Why:** if a view takes a second on the phone, that changes the plan (what to cache, what runs on a change) before screens are built on it; measuring takes one session. It also gives B-24's battery and heap budget, and B-42's cost, their first numbers.

### Q103. Moving a task into a view without dragging

On the desktop a task is dropped on a view in the sidebar ([UI-19], [DROP-07]): the view's add rules are applied. There is no command for it (`task.dropOnTask` exists, for re-nesting by drag; nothing applies a view's rules from a picker), so the phone, without a sidebar beside the list, has no way at all, and the keyboard has none on the desktop either ([CMD-06]).

1. **A command, *Move to view…*: a picker of the views that are drop targets ([DROP-07]), with the same preview of the changes as the drop's callout ([UI-19]); in the row menu, the selection bar and the palette, on both.**
2. **Phone only.**

**Recommendation: 1.** **Why:** the drop's rule is core's (`applyViewToTasksTx`), so the command is a new entry point onto an existing operation (lesson 7: every path through the one rule); and it closes a keyboard gap on the desktop that [CMD-06] already promises.

### Q104. Undo on the phone

There is no ⌘Z. The toast's Undo is the only undo, for 6 seconds ([UI-72], `TOAST_MS`), and "while the pointer is over it" doesn't happen on touch.

1. ***Undo* and *Redo* in the view's "⋯" menu** (the command stack is the same, [CMD-15]); the toast unchanged.
2. **A longer toast on the phone** (say 10 s).
3. **Both.**

**Recommendation: 1.** **Why:** it reaches the whole stack (200 steps) at any time, the way the desktop's ⌘Z does; a longer toast still loses the action after it closes, and covers the list longer.

### Q105. Creating tasks on the phone

The desktop creates tasks in the list ([CMD-27]: an entry row, ⇧⏎ for another, Tab to nest); [UI-25] and the mock give the phone a floating + and a sheet; B-06 parked the floating button for the phone.

1. **The floating + opens a sheet with the entry row's quick entry** ([UI-25], [CMD-36]–[CMD-43]): *Add* (closes) and *Add another* (keeps it open, as ⇧⏎); the task goes where [CMD-29] says it goes in that view. A subtask: *New subtask* in the row menu and on the task's screen opens the same sheet under it.
2. **The entry row at the end of the list, as on the desktop** (the "New task" row), with buttons for ⇧⏎ and Tab.
   - Con: the soft keyboard covers the bottom of the list, where the row is.

**Recommendation: 1.** **Why:** the mock and [UI-25] already say so; a sheet stays above the keyboard; *Add another* and *New subtask* replace the two keys a phone doesn't have, using the same quick entry, so nothing is parsed twice.

### Q106. Opening and editing a task

The desktop opens a task's details with a double-click or Space, and edits the title in the row ([UI-69]: a click on the selected title).

1. **A tap on a row opens the task's screen** ([UI-24]: the detail full screen); the checkbox completes; no editing in the row on the phone; the title and every field are edited on the task's screen.
2. **A tap selects, a second tap opens.**
   - Con: two taps for the commonest action; iOS has no hover to show selection.

**Recommendation: 1.** **Why:** [UI-24] says so; selection on the phone exists only in the selection mode (Q94), so a tap needn't select; the row editor's timing ([UI-69], `DOUBLE_CLICK_MS`) is a mouse rule.

### Q107. Lifecycle: what happens to typing when iOS hides or closes the app

iOS suspends a backgrounded installed app without a blur, and may end it (R-211). Today a field's draft saves on blur; the entry row's text and an open edit live only in memory.

1. **On hidden, save what is being typed as a blur would** (a field's draft is saved; the sheet's text and an open edit are kept on the device, `LocalState`, and restored when the app returns).
2. **Keep everything on the device, save nothing until the person confirms.**

**Recommendation: 1.** **Why:** it matches what leaving a field already does on the desktop, so there is one rule; the sheet's text isn't a task yet, so it is kept, not saved. With it, from R-211 and needing no choice: one page-lifecycle owner in the app; the queue's watchdog counts only visible time (a frozen page is not a storage fault); on return, the day is checked and sync reconnects if it isn't *Synced*. Measured first on the iPhone (rule 11).

### Q108. Hints that are keys, and meanings shown only on hover

1. **On touch, no key glyphs** (an input mode beside the platform, `key-hints.ts`; R-138's platform reading), and **every meaning shown only in a `title=`** (why a chip is muted, why a view needs repair, why the quick filter's text isn't a filter) **also as text** on the task's screen or under the control.
2. **Keep the glyphs** (an iPad with a keyboard uses them).

**Recommendation: 1, with the input mode following the last input** (a key press shows glyphs again, so an iPad with a keyboard keeps them). **Why:** glyphs on a phone are noise, and a meaning that needs a hover is lost on touch; R-209 lists each one.

## Part 2: what the phone's spec lacks

Today the phone has five IDs: [UI-24] (three screens, 46px rows, a floating +), [UI-25] (the sheet's quick entry), [UI-26] (gestures), [UI-27] (the deadline chip), [UI-32] (44px targets). They predate ADRs 039, 053, 100, 139, 146 and every Phase 4 screen. What to write, once Part 1 is answered:

| Surface | Spec today | Recommended |
|---|---|---|
| The views screen | "a view list screen" | The sidebar's contents in one column: *Quick find* (the palette, [CMD-31]) at the top; built-in views, groups and their views; *New view*; at the bottom the sidebar's footer ([UI-62]): the sync status ([UI-76]), Help, Trash, Settings. A tap opens a view; a long-press opens the view's menu ([UI-57]). The app opens on the last view ([DATA-13]'s `LAST_VIEW`), not on this screen. |
| A view's screen | "a large serif title, 46px rows and a floating + button" | As the mock: "‹ Views", the title and date ([UI-04]'s, at a phone size token), "⋯" (the view's menu: *Edit view*, *Quick filter*, *Select*, *Undo*/*Redo*, the view's commands); rows at `--row-h-phone` (46px, a token); the nesting indent at a phone token (16px rather than 28px: depth 8 at 28px is 224px of a 390px screen); the floating + (Q105); chips per [UI-08] at the phone's formats ([UI-27]). |
| A task's screen | "task detail full screen" | The detail pane's contents ([UI-05], [UI-51] for several) full screen, with "‹" back to the list; the title edited in place; *New subtask*, *Move to…*, *Delete* in its "⋯". |
| The row menu | [UI-50] (right-click) | Opened by a long-press, always for the pressed row (R-206), with every drag result as a command (Q93, Q103). |
| Several tasks | none | The selection mode (Q94) and its bottom bar. |
| Creating | [UI-25] | The sheet (Q105): where it sits above the keyboard; *Add*, *Add another*; *New subtask*; the toast as [CMD-30]. |
| Settings | [UI-64] (tabs and list-panel sections) | A list of sections, each a screen; a list-panel section ([UI-58], [UI-65], [PROP-19]) becomes a list screen and a panel screen. |
| The view editor | [UI-20], [UI-21] | Full screen, its side column below the filter; Builder and Text both kept. |
| Help, the Trash | [UI-60], [UI-63] | Full screens on the stack; the Trash's row actions as a row menu. |
| Dialogs | ADR 132's dialogs, [UI-23], [UI-80] | Full-width sheets; the sync set-up and *Join* gain *Scan the code* (Q96). |
| The toast, the banners | [UI-72], [UI-73], [UI-81] | Above the home indicator (safe-area insets); "while the pointer is over it" reads "while it is touched" on the phone; *Undo* also in "⋯" (Q104). |
| Gestures | [UI-26] | Q93 and Q102; Back by the iOS edge swipe as by "‹". |
| Sizes | [UI-32] | Every target at least 44px (`--hit-min`), text inputs at least 16px (below that iOS zooms on focus), named in tokens; R-204's size rule. |
| Words | [UI-40] says "on this computer" | Device-neutral words ("on this device") for [UI-40]; no key glyphs on touch (Q108). |
| Lifecycle | none | Q107's rule as a spec ID ([UI-53]'s family: what survives the app being hidden or closed). |
| Speed | [UI-36] (an M-series Mac) | A phone budget from Q100's measurement. |
| Export | [EXP-01], [UI-23] | The share sheet (Q98). |
| The exit's checks by hand | none | In `docs/phases.md`: the soft keyboard opens on every field a control focuses (R-208); a long-press menu's row (R-206); the camera scan (Q96); data kept across a force-quit and a week away; a tab and the installed app (Q97). |

## Part 3: checks on the iPhone before the ADRs (the owner, about 15 minutes in all)

Each decides a design, so they come first (rule 11: measure before building):
1. **Tab and installed app (Q97):** a task added in a Safari tab: there in the installed app?
2. **The keyboard (R-208):** in the installed app, tap the list's "New task" row: does the keyboard come up? (If not, every field the queue focuses needs ADR 053's exception.)
3. **The long-press (R-206):** with one task selected, long-press another: whose menu opens?
4. **The camera (Q96):** a session prepares a test page; does the installed app get the camera?
5. **The speed (Q100):** the installed app with `?seed=large` (a session gives the steps).

### Results (the owner, 2026-10-22)

1. **Tab and installed app:** a task added in a Safari tab is not in the app added to the Home Screen: their storage is separate. Q97 (i)'s words are needed (turn on sync or export before installing, then *Join* in the installed app).
2. **The keyboard:** tapping the list's "New task" row in the installed app brings up the keyboard. R-208 doesn't hold for the entry row; no exception to ADR 053 is needed there (each field a control opens is checked as the phone screens are built).
3. **The long-press:** the menu acts on the selected task, not the pressed one. R-206 is confirmed: a bug in the app as it is (the menu holds *Delete task*), fixed first, by Q93's rule (the menu's target is the row that opened it).
4. **The camera:** not run; the owner wants it tested in this app, so the scanner (Q96 option 1) is built, deployed and tried in the installed app; if the camera fails there, it is taken out and paste stays (option 2).
5. **The speed:** after the phone joins the owner's account, so it is measured with the real data.

## What follows the answers

1. The spec pass: [UI-24]–[UI-27] and [UI-32] rewritten, new IDs for Part 2's rows, in one commit with the ADRs.
2. The ADRs: the phone layout (Q91, Part 2), the phone's input (Q93, Q94, Q102, Q106, Q108), the phone's tests (Q92), the page's lifecycle (Q107), the scanner (Q96, [SYNC-22] amended).
3. The guards before the screens (ADR 170): the size tokens and the stylelint rule (R-204), the phone Playwright project with a smoke test, the registry test for touch paths (Q95), the 44px check.
4. Then the screens, in R-204's order: the fixed widths, the shell, each screen; a scoped review every 6 product commits.
