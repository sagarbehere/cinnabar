# Open questions

Format: `## OQ-NN Title`, then Status (`open` / `resolved`), Raised, Resolution. Numbers are never reused.

## OQ-01 Dropping a task onto a view it already matches

- Status: resolved (2026-09-27, owner approved)
- Raised: 2026-09-27. The "Drop a task on a view" mock shows `do → Mon 28 Sep` when dropping a Today task onto This week on Sun 27 Sep.
- Resolution: If the task already matches the view's filter, the drop is a **no-op**: no rules apply (explicit rules included) and the toast says "Already in <View>". The mock contradicts the inverter spec (`within this_week` → today when today is in range; minimal change); the spec wins. The §7 toast example is replaced with a realistic case.

## OQ-02 Completed subtasks in context mode

- Status: resolved (2026-09-27, owner approved); superseded by ADR 023 (accepted 2026-09-28): the "Show N completed" row is removed, and views show only what their filter matches.
- Raised: 2026-09-27. Today (`open & do <= today`) mocks show a completed subtask (desktop inline, phone "Show 1 completed").
- Resolution: A display rule, not a filter change. In `context` mode, done/cancelled children of a visible task sit behind a **"Show N completed"** row, collapsed by default; expansion is local-only UI state. Per-view option `layout_opts.completed_children`: `"collapsed"` (default) | `"hidden"`. A task completed in the current view lingers (struck through) until the user leaves the view.

## OQ-03 Row chip formats

- Status: resolved (2026-09-27, owner approved)
- Raised: 2026-09-27. Mocks show chips not described in the brief.
- Resolution:
  - **Progress:** closed (done + cancelled) / total direct children, excluding deleted, e.g. "1 of 5". Only on tasks with children.
  - **Deadline:** always absolute, red with a flag: "Sat 3 Oct"; year appended if not the current year. On phone: weekday only within 6 days.
  - **Due:** relative — "Due Today", "Due Tomorrow", "Due Wed" within 6 days, else "Due 12 Oct". Overdue in red.
  - **Duration:** "15m", "1h", "1h 30m".
  - **Order:** progress, tags, `chip_props` (view order), due, deadline.

## OQ-04 Package manager

- Status: resolved (2026-09-27, owner approved)
- Raised: 2026-09-27.
- Resolution: npm workspaces instead of pnpm; Node pinned to 24.21.0 LTS. See ADR 015.

## OQ-05 License

- Status: resolved (2026-09-27, owner approved)
- Raised: 2026-09-27 (brief §19.6).
- Resolution: AGPL-3.0 for the app, MIT for `packages/filter`. Amended 2026-11-04 by ADR 197: the app's AGPL gains an App Store exception (`LICENSE-APP-STORE-EXCEPTION.md`).

## OQ-06 Xcode requirement

- Status: resolved (2026-09-27)
- Raised: 2026-09-27.
- Resolution: macOS builds need only the Xcode Command Line Tools (installed). Full Xcode would be needed only for a native iOS app; with the PWA decision (OQ-07, ADR 016) it is not needed at all.
- Since (the owner, 2026-11-13): Xcode 27.2 is installed and the active developer directory, ahead of Phase 7's native iOS and iPadOS build (ADR 199); Phase 7's first ADR records it and supersedes this answer (R-476).

## OQ-07 iOS distribution cost

- Status: resolved (2026-09-27, owner approved)
- Raised: 2026-09-27 (brief §19.1).
- Resolution: No developer account. The iPhone app is the web build installed as a PWA from Safari, served from the VPS behind a bypassed hostname. No reminders on iPhone in v1. Spike gate G3 is re-scoped to the PWA. See ADR 016.
- Since (2026-11-13): Phase 7 (ADR 199) brings a native iOS and iPadOS build with reminders; the owner leans to the $99 program and TestFlight. Phase 7's first ADR decides it and supersedes this answer (Q125–Q131 of the 2026-11-13 review; R-476).

## OQ-08 Docker for spike gate G4

- Status: resolved (2026-09-27): the relay ran as a plain Node process for G4 (ADR 014). The VPS was to use Docker Engine; since ADR 135 (2026-10-17) the relay runs under systemd instead.
- Raised: 2026-09-27.
- Notes: Docker Desktop is not installed and is not required: on the Mac the relay can run as a plain Node process for the localhost spike (or under free Docker alternatives such as Colima). Verify against Evolu's current docs and record in ADR 014. (Superseded for production by ADR 135: systemd, not Docker.)

## OQ-09 Per-property merge

- Status: resolved (2026-09-27): a `task_prop` table, one row per (task, property) with a deterministic id; ADR 014, [DATA-20]–[DATA-22].
- Raised: 2026-09-27 (brief §14.1, §19.7).
- Notes: `props` JSON column (per-column LWW: concurrent edits to different properties conflict) vs a separate `task_prop(task_id, key, value)` table. Recommended: separate table. Decided in spike gate G6, recorded in ADR 014.

## OQ-10 Rules inferred while splitting the brief

- Status: resolved (2026-09-27, owner approved all, including clearing `completed_at` on reopen)
- Raised: 2026-09-27.
- Notes: The brief implies these but does not state them. They were written into the spec as the most conventional reading; the owner confirms or corrects:
  - [CMD-08] indent → last child of the previous sibling; outdent → next sibling of the parent; both move the subtree.
  - [CMD-17] running a new command clears the redo stack.
  - [TREE-05] inserting between siblings never rewrites other siblings' `order_key`s.
  - [TREE-14] Undo of a delete restores the whole subtree in one step.
  - [DROP-06] meaning of `set`, `set_if_empty`, `add`, `remove`, `clear`.
  - [FILT-01] an unknown field is a validation error (a view referencing a *deleted* property is flagged "needs repair" instead, per the properties spec).
  - [FILT-07] parse errors carry a position and a message.
  - [AGENT-05] the agent's `sql_where` (ADR 129 decision 6; was `read_only_sql`) uses the same read-only validation as raw `sql` filter nodes.
  - [PROP-13] `show_as_chip` decides whether a property joins `chip_props` in newly created views (from the Properties mock).
  - [UI-18] the "new parent" label on the target while re-nesting (from the Drag to re-nest mock).
  - **Resolved:** [DATA-07] said `completed_at` is set when status leaves `open`. On reopen it is now cleared to null, so a reopened task leaves the Logbook and drops its old completion time.

## OQ-11 Merging concurrent tag edits

- Status: resolved (2026-09-27, owner approved option (b)): a `task_tag` table, [DATA-24], [DATA-25].
- Raised: 2026-09-27 (found in spike gate G6, ADR 014).
- Notes: `task.tags` is a JSON array, so like the old `props` column it merges as a whole: if the Mac adds `#work` while the iPhone adds `#calls` to the same task offline, one tag is lost. Options: (a) accept it (tags change rarely, and concurrent offline tag edits on one task are rare); (b) store tags as rows in a `task_tag(id = hash(task_id, tag), task_id, tag, is_deleted)` table, like `task_prop`, so concurrent adds and removes all survive. Proposed: (b), decided before Phase 1 builds the data model.

## OQ-12 Filter and inversion gaps found while planning Phase 1

- Status: resolved (2026-09-27, owner approved the conservative choices below)
- Raised: 2026-09-27.
- Notes: The brief's built-in views table and inverter rules didn't cover these cases. The conservative choices below are now in the spec:
  - [INV-19] `do <= today` (Today) infers do → today: inclusive date bounds set the bound. Exclusive bounds, and ordering on numbers, durations and selects (e.g. `priority >= P2`), are uninvertible; a view can still add an explicit rule.
  - Built-in drop rules: Upcoming's do → tomorrow, Someday's clear do and Logbook's status → done are **explicit** seed rules, because the inverter can't infer them (Someday's filter doesn't require an empty do date; Logbook's `done | cancelled` has two choices). Inbox's inferred rules also clear tags, since its filter requires `no tags`.
  - [INV-18]/[INV-20]–[INV-24] spell out the inverter's remaining cases (satisfied children need no change, `in`/`nin`/`neq`, negation, which fields are settable, cycles, a final re-check).
  - [FILT-16] empty values: `energy != high` **does** match tasks with no energy; `priority >= P2` does not match tasks with no priority.
  - [FILT-17] operators are type-checked against fields.
  - [DATA-26] property keys can't shadow built-in names (a property keyed `title` would collide with the column).
  - The text syntax's details (operator spellings, how `under:"Title"` resolves titles to ids, durations like `1h30m`) are defined by the Peggy grammar and published in `docs/generated/filter-grammar.md`.

## OQ-13 Project tasks show up in the Inbox

- Status: superseded (2026-09-27) by ADR 019: the Inbox is an explicit `inbox` flag. Previously resolved with option (b), `open & no parent & no do & no tags & child_count = 0`, which hid an Inbox item as soon as it got a subtask.
- Raised: 2026-09-27 (found with the fixture dataset, [VIEW-09]).
- Notes: The confirmed Inbox filter is `open & no parent & no do & no tags`. A project is just a top-level task with children (ADR 007), and project roots usually have no do date or tags, so "Todo app", "Home" and "Finances" all appear in the Inbox (and in Anytime). Options: (a) keep the definition, so a project leaves the Inbox once it gets a tag or date; (b) exclude tasks with children: `open & no parent & no do & no tags & child_count = 0`, which the filter language can already express. Proposed: (b) for Inbox; Anytime stays as is (projects without dates belong there). Owner to decide; until then the spec's definition stands.

## OQ-14 Gaps found while planning Phase 3

- Status: resolved (2026-09-28, owner approved these defaults as they stand)
- Raised: 2026-09-27.
- Notes: Conservative choices now in the spec:
  - [DATA-27] a synced `setting` table holds week start (it changes what `this_week` means on every device and for the agent); the theme stays local.
  - [PROP-15] "convert values" goes through the value's text form (e.g. `1h 30m` → 90 minutes, option labels → option ids).
  - [PROP-16] deleting a property also clears its values (the mock says "Clears it from 23 tasks"), undoably.
  - [UI-41] the SQL tab shows the compiled SQL read-only; editing it turns the filter into a raw SQL fragment, after which drop rules can't be inferred.
  - [VIEW-11] views apply their sort (seeded in Phase 2 but not yet applied to the list).
  - [EXP-05] export includes deleted rows; a merge import only overwrites an existing row with a newer one.
  - Sidebar groups are created on demand (e.g. when pinning a project); none are seeded.
  - [DROP-08] the editor's warning blocks saving only when the view has rules you wrote that don't work. A view with no rules whose filter can't be inverted can still be saved; the editor says it isn't a drop target ([DROP-07]).
  - A new view starts with an empty filter (all tasks), pinned, with the "show as chip" properties.
  - `/` opens the view editor on its Text tab (the Phase 2 quick filter picker is gone); the filter pill and the view options button open it on the Builder tab.
  - Turning compiled SQL into a raw fragment freezes relative dates at today's values (the SQL tab says so).

## OQ-15 Defaults chosen while writing ADR 019 (Inbox flag, Today, lingering)

- Status: resolved (2026-09-27, owner accepted these defaults with ADR 019)
- Raised: 2026-09-27.
- Notes: The owner approved the approach (flag, processing, Today with due and deadline, Hermes into the Inbox, the edge cases, one countdown for completed and misfiled tasks). These details weren't discussed and use the conservative option:
  - ~~Giving an Inbox task a do date or a tag also processes it.~~ Superseded by ADR 020: a do date takes a task out of the Inbox through the Inbox's filter; tags don't.
  - "Mark processed" is bound to `E` ([CMD-18]), like "archive" in mail clients; it was free in the keymap.
  - Dropping a task onto the Inbox only sets the flag; it no longer clears its do date and tags.
  - The Inbox badge counts every flagged open task, subtasks included, like every other view's count.
  - A misfiled new task's destination is the first view in sidebar order it matches ([UI-42]).
  - ~~The agent's `create_task` skips the Inbox when the call gives a do date, a tag or an unflagged parent, since those process a task anyway.~~ Superseded: [AGENT-10] as ADR 216 left it (a do date, tags or Someday, unless `inbox: true`; a parent: inherited).
  - This week keeps `open & do in this_week`; only Today gains due and deadline.

## OQ-16 Consequences of ADR 020 to confirm in daily use

- Status: resolved (2026-09-27, owner accepted both)
- Raised: 2026-09-27.
- Notes: Both follow from the four rules in ADR 020 rather than from special cases:
  - Giving an Inbox *parent* a do date (or a tag) takes only the parent out of the Inbox. Its undated subtasks stay there, under it as a dimmed context row, because they are still undated and unfiled. The alternative would be a rule that treats a parent's date as the branch's, which the rules deliberately avoid.
  - Moving a task under a different parent clears its own values for inherited fields ([TREE-15]), so a subtask that was individually parked in Someday joins its new branch's Someday value. Moving to the top level keeps them.

## OQ-17 Moves and inherited dates

- Status: resolved (2026-09-28, owner approved as it stands)
- Raised: 2026-09-27, while implementing ADR 020.
- Notes: [TREE-15] as first written cleared a moved task's own values for *every* inherited field. With due date and deadline inherited by default, that would erase a task's own due date or deadline whenever it moved. The conservative reading, now in the spec: a move resets only inherited yes/no fields (`inbox`, `someday`, and yes/no properties), which is what filing a capture needs. Dates and other values stay with the task; only what it inherits changes.

## OQ-18 A small local AI model for typed input

- Status: deferred (by owner, 2026-11-02, in conversation): until after the agent's phase (Phase 8 since ADR 199), judged against what the agent leaves typed input lacking.
- Raised: 2026-09-28, by the owner, while fixing typed-date quirks ([CMD-21]).
- Notes: the idea is a small on-device model (for example a 0.5–3B open model in WebGPU, or Apple's on-device model through a native plugin) as a *fallback* for input the deterministic parsers reject: dates chrono can't read, and plain-language filters ("work tasks due this week" → filter text, checked by the filter parser). It would not replace chrono: the picker parses on every keystroke, and small models are unreliable at date arithmetic. Against it for now: a download of hundreds of MB to GB per device, a different runtime on the Mac app and the iPhone PWA, and overlap with the agent (Phase 8, ADR 199), which already brings a large model to the task tools. Decide after Hermes is in use.

## OQ-19 Browser data cleared on the web app or PWA

- Status: resolved (R-186, 2026-10-21; its last part by the owner, 2026-11-02). Settled: no onboarding flow, the phrase shown with its warning when sync is set up (ADR 139); persistent storage requested, its result shown in Settings → Data (ADR 148). Built: Safari's 7-day rule as a line in Settings → Data in an iOS Safari tab only, no prompt (Q97, ADR 168). R-211's install hint: the owner's check (2026-10-22) found the Home Screen app's data separate from the tab's, so Settings → Data in a Safari tab says to set up sync and join from the Home Screen, or export and import ([UI-40], ADR 168's amendment, D40). Decided (by owner, 2026-11-02, in conversation): no reminder to export for now; a quiet "last exported" line in Settings → Data with sync off when the app has users without sync.
- Raised: 2026-10-01, by the owner: what happens if someone uses the app at a public URL and clears their cookies?
- Notes: the local database lives in the site's origin storage (OPFS, through Evolu), so "Clear cookies and site data" (or Safari's "Remove all website data") deletes it; clearing cookies alone doesn't. Safari also deletes script-writable storage of a site used in a tab after 7 days without a visit; a Home Screen PWA is exempt. Facts found in the code on 2026-10-01:
  - The app doesn't call `navigator.storage.persist()`, so the browser may also evict the data under storage pressure. The "can't store data permanently" banner (`volatile` in `App.vue`) only means OPFS was unavailable and the database runs in memory.
  - A browser keeps the owner's mnemonic in `localStorage` (`cinnabar:owner`; the Mac app in the Keychain since ADR 140). Clearing site data removes it together with the database, so even with sync on, recovery needs the mnemonic saved somewhere else.
  - With sync (Phase 4), the relay keeps every change encrypted; restoring the account from its mnemonic downloads everything again (checked in the Phase 0 spike, G3). Without sync, only an export file helps.
- To decide (as raised): whether onboarding ([UI-23]) makes saving the recovery phrase hard to skip; whether to request persistent storage, and show its result; whether to warn web (non-installed) users about Safari's 7-day rule and suggest installing; whether to remind users without sync to export.

## OQ-20 Indenting, outdenting or dragging several tasks at once

- Status: resolved (by owner, 2026-10-11: the proposal below, fixed with R-49); built 2026-10-11 (ADR 081)
- Raised: 2026-10-11, while moving indent and outdent into core operations (ADR 077 unit e4).
- Notes: measured in core, with several tasks selected. Each task is placed from what is stored, and the writes before it in the same step aren't visible yet:
  - Indent (`Tab`) of B and C, with top-level X, A, B, C: B goes under A, and C under B (a staircase).
  - Outdent (`⇧Tab`) of A, B and C from under X: the top level becomes X, B, C, A.
  - Dragging A, B and C before T in a hand-ordered list gives C, A, B; after T, likewise out of order.

  [CMD-08] describes one task. A fix needs order keys chained inside one step, which R-49 (`ordering.ts`) builds.
- Decided (the owner accepted the proposal): indent puts every selected task under the nearest task above the selection that isn't selected, in their order; outdent puts them after their parent, in their order; a drag keeps their order. It is fixed with R-49, spec first ([CMD-08] for several tasks, [TREE-06] for a drag), with the multi-task tests deferred from ADR 077 unit e4's review (F2).

## OQ-21 What an edit in progress does when another device deletes what it edits

- Status: **resolved (by owner, 2026-10-14, in conversation): (a).** The row or picker goes with what it edited, as before; [UI-53] says so.
- Raised: 2026-10-14, while fixing ADR 108's class (keys held by something not drawn).
- Notes: [UI-53] says a refresh never discards text being typed or an open picker. When another device deletes the task being edited in its row, or the property whose value picker is open, the row or the picker leaves the screen today, and the text typed is lost; before 2026-10-14 the keys also stayed held, unseen (fixed: the edit ends, the picker closes). The question is only what the screen should do: (a) as now, the row or picker goes with what it edited (the task is in the Trash, Undo-able there); or (b) keep the row and its text, say the task was deleted elsewhere, and let Enter restore it with the new title.
- Recommendation: (a), since what was edited is gone and the Trash holds it; [UI-53] gets a sentence saying so.

## OQ-22 A tag renamed on one device while another removes it from a task

- Status: **resolved (by owner, 2026-10-16, in conversation): (a).** [UI-65] says so; `tests/sync/tags.test.ts` pins both outcomes.
- Raised: 2026-10-16, while writing R-109's two-replica tests.
- Notes: measured on two Evolu replicas: the Mac renames `#work` to `#job` while the phone removes `#work` from "Plan trip". After sync, "Plan trip" has `#job` on both devices: the rename added `#job` to every task it saw with `#work`, and the phone's removal touched only the `#work` row. So the removal is lost, and the task shows a tag its user just took off, under the new name. Each row converges as [DATA-25] says; [UI-65] says nothing about a rename meeting a concurrent removal. (A rename meeting a concurrent *add* of the old tag keeps the add as `#work`, which R-109's tests pin: nothing is lost there.)
- Options: (a) accept it, and say so in [UI-65] (rare; nothing is lost, the person removes `#job` again); (b) a repair after sync that removes the new tag where the old one was removed later than the rename, which needs the rename recorded somewhere it can read (a new synced fact, an ADR).
- Recommendation: (a).

## OQ-23 A right-click on another view while the view editor asks about its changes

- Status: resolved, 2026-10-17: the owner chose (a), the recommendation.
- Raised: 2026-10-16, by review F1 of `bfc2bbc` (R-80, ADR 127 decision 2).
- Notes: a right-click on a sidebar view now opens it as a click does (Q50), so with unsaved changes in the view editor it asks first and the open view stays. The menu the right-click shows is built from the open view, so its Delete, Unpin and Reset would act on the view behind the question, not the one right-clicked.
- Options: (a) the menu has nothing in it while the question is asked; the person answers, and right-clicks again; (b) the menu waits and shows for the right-clicked view once "Discard" opens it; (c) the menu acts on the right-clicked view even before it opens.
- Recommendation: (a): no command can act on a view the person didn't mean, and it needs no new UI. Built so in `menus.ts` (`viewMenu` is empty while `editor.leaving` is set), [UI-57] says so, and `editor.test.ts` checks it; `ContextMenu.vue` closes its root whenever it is open with no items, so the empty menu neither holds the keys nor appears after the answer (`tests/e2e/sidebar-menu.spec.ts`).


## OQ-24 Choosing a relay when others run Cinnabar

- Status: answered by the owner (2026-10-17): (b), the relay is a setting in the app. ADR 137 (accepted 2026-10-18) builds it: the setting is per device (`LocalState`: a new device needs the relay before anything syncs, so it is entered with the recovery phrase); none set means local-only; a build may give a default (the owner's build its relay, a public release none); the Mac app's CSP allows `wss:` to any host; it reverses ADR 130 and changes [SYNC-19] and [UI-23].
- Raised: 2026-10-17, by the owner: Cinnabar will be open source, for others to use as well.
- Question: today the relay URL is part of the build ([SYNC-19], ADR 130): one build setting names it, and the Mac app's Content-Security-Policy allows only that host. That works when everyone builds their own app; it doesn't when people install a released build, which would sync through the build's relay (and `infra/relay` admits only the owners it lists). Options: (a) keep it in the build: anyone who syncs builds the app with their relay (simplest, the CSP stays exact); (b) the person enters their relay in onboarding or Settings, and the CSP allows `wss:` to any host (a released build works with any relay; the CSP is wider; onboarding asks one more thing, against ADR 130); (c) a released build lets the person choose, a self-built one keeps (a). Decide before Phase 4's onboarding is built.

## OQ-25 A stored date or time that isn't one

- Status: resolved (the owner, 2026-10-18, in conversation): (a), read it as not set; [DATA-43]
- Raised: 2026-10-18, by B-04's reader test (`packages/core/src/stored-readers.test.ts`): sync, an import from another client or a newer version can leave a task's `do_date`, `due_date`, `deadline` or `do_time` holding text the write check refuses (`taskFieldProblem`: "2026-13-40", "soon", "").
- Question: today such a value reads as the text itself: core doesn't throw, but filters compare it as text (`do < today` is true for "", false for "soon"), the row's chip shows it as it can, and nothing says it is wrong. Options: (a) read it as not set (in `tasks_v`, as [DATA-15] reads a property value that isn't JSON), leaving the row as it is; (b) read it as not set and mark the task as needing repair, with a repair that clears it; (c) leave it as now. Recommended: (a), [DATA-15]'s rule for every stored value, and a spec line in [DATA-05] / [DATA-10].

## OQ-26 A tap on a recognised part in the quick-add sheet

- Status: answered by the owner (2026-10-23, in conversation): (a). On touch, a tap in the sheet's text only places the caret; each recognised part in the summary line has its own *Keep as text*. Written into [UI-25].
- Question: on the desktop a click on a recognised part of the entry row's text (a tint) keeps it as text ([CMD-41]: "Click to keep as text"). On a phone a tap is also how the caret is placed, so a tap to fix a typo inside `tomorrow` would turn the date into title text. Options: (a) on touch, a tap only places the caret, and keeping a part as text is a button in the sheet's summary line for each recognised part; (b) a tap keeps it as text, as on the desktop, and the caret is placed by iOS's own press-and-drag; (c) a long-press on the part keeps it as text. Recommended: (a): a tap means one thing in a text field, and the summary line already lists each part.

## OQ-27 Touch on the iPad's desktop arrangement

- Status: answered by the owner (2026-10-26, in conversation): yes, a unit for it. Built 2026-10-31 (ADR 172's amendment, [UI-32]); **closed 2026-11-14**: the owner's check on the 13" iPad Pro, from the home screen, found the desktop arrangement good by finger, but for one fault: a long-press on a sidebar view selected its name, so iPadOS's text menu covered the view's menu; fixed the same day (every menu's trigger selects no text, [UI-57]).
- Raised: 2026-10-26. ADR 172 gives every iPad (at least 744 by 1024) the desktop arrangement, and the phone's press sizes ([UI-32]: `--press-min`, `--control-h…`) and its long-press menus ([UI-83]) follow the phone's arrangement, not the pointer. So on an iPad a finger meets the desktop's 32px controls, and right-click, hover and double-click are the mouse's. A window narrower than 600px (Split View, Slide Over) is the phone's arrangement already.
- Resolution: one unit after ADR 172's remaining phone screens, before the mid-phase review: the touch sizes and long-press follow a coarse main pointer (`pointer: coarse`) in either arrangement, an amendment to ADR 172, and a check on the owner's iPad (a 13" iPad Pro; no iPad mini to check, 2026-11-14). An iPad arrangement of its own only if that check finds the desktop's too cramped.

## OQ-28 [UI-100]'s and [UI-108]'s own 200 ms

- Status: resolved (2026-11-15, the owner, in conversation: "I agree with your recommendation")
- Raised: 2026-11-14. The owner set the speed budgets at about twice what is measured that day ([UI-36] 300 ms, `perf:browser`'s, f5875ca) and the sweep's limit at 500 ms (ADR 186's amendment). Two spec rules keep budgets of their own, 200 ms: [UI-100] (a minute's re-query of a list naming `now`, to the rows drawn; and a minute's tick in Today at 10,000 tasks, to the chips redrawn) and [UI-108] (a re-plan of the reminders at 10,000 tasks); [UI-108] cited ADR 186 for it, which no longer sets that figure. The question: do they stay at 200 ms, or move to about twice what is measured, as the others did?
- Resolution: both stay at 200 ms, their own figure, not twice what is measured. Measured at 10,000 tasks (2026-11-15): a minute's tick in Today 36–38 ms, a list naming `now` re-read 132–134 ms, a reminders' plan 29 ms (under load). Twice those would tighten two of them (75 ms, 60 ms), making them fail on a busy machine, which the rule exists to prevent, and loosen the one a person feels (270 ms); 200 ms is about where waiting starts to show, and all three sit well inside it.

## OQ-29 What the web app says about reminders, now that there is an iOS app

- Status: resolved (2026-11-16, the owner, in conversation: "Yes, that wording works.")
- Raised: 2026-11-15, R-487 of `docs/reviews/2026-11-15-scoped-review.md`
- The web app's Settings → Notifications ([UI-107], `NOTIFY_WORDS.browser`) says "Reminders come from the Mac app. A browser can’t remind you while Cinnabar is closed." The iOS app reminds too (ADR 207 unit 3), but until Phase 7's exit it runs only on the owner's throwaway account, from a debug build or TestFlight.
- Options: (a) keep "the Mac app" until Phase 7's exit, then "the Mac and iPhone apps"; (b) name both now.
- Recommendation: (a): a person reading it today can't get the iOS app; the words change with the exit, in the commit that records it.
- Resolution: neither option. The owner: no platform named, as Windows, Linux and Android apps will come and the text shouldn't change with each; "come from" was unclear; "while Cinnabar is closed" implied the browser reminds while open, which it never does; and a web app installed or added to the Home Screen looks like "the app" to a person who isn't technical. The words: "This is Cinnabar's web version. It doesn't show reminders, even when installed or added to your Home Screen. Cinnabar's downloadable apps do." ([UI-107]; a core test checks they name no platform).


## OQ-30 Grouping a view by a choice property (ADR 212)

- Status: resolved (2026-11-19, the owner, in conversation: each point's recommendation)
- Raised: 2026-11-19, the owner, from a Todoist user's wish: a view grouped by priority, each group in its own order, by a rule or by hand.
- (a) **Which properties may group a view.** Options: one-choice properties only; also yes/no; also multi-choice and tags (a task in several groups). Recommendation: one-choice only: a task in several groups raises what dragging, counting and selecting it mean, and yes/no is two groups a filter already gives.
- (b) **Where "No value" goes.** Options: last; first, as date groups have it. Recommendation: last, as a sort puts empty values last: for priority, "no priority" reads as the lowest.
- (c) **A drag into another group.** Options: it sets the task's value to that group's (Todoist's board does); it is refused (the drop line stays in the task's own group). Recommendation: it sets the value, one step with its toast and Undo; refused, a task dragged to P2 springs back, which reads as broken.
- (d) **A new task made inside a group.** Options: it takes the group's value; it takes only what the view's rules give. Recommendation: it takes the group's value, so it stays where the entry row was, as [CMD-29] promises.
- Resolution: (a) one-choice properties only; (b) "No value" last; (c) a drop into another group sets the task's own value; (d) a new task made in a group takes its value. ADR 212's decisions 1, 2, 4 and 5 as written.

## OQ-31 What grouped views should add, from ADR 212's second user test

- Status: resolved (2026-11-20, the owner, in conversation: "Yes, write it on that basis")
- Raised: 2026-11-20, the second independent user test of grouping by a choice property (what a person coming from Todoist would expect and can't do).
- (a) A drop target for an option with no tasks (empty groups are hidden, so nothing can be dragged into P4 or an empty P1).
- (b) A group that folds, with its count on the heading; headings a screen reader can jump between, and keys to the next or previous group.
- (c) The entry row saying the value the new task will get ("· Priority P2") before anything is typed.
- (d) The view editor's preview drawn grouped; a dimmed parent's count per group, not its total; the groups' direction or "No value" first; a second level of grouping; the pill opening the grouping choice.
- Recommendation: (b) and (c) first (they remove the doubt the test showed, and folding is what sections do in Todoist); (a) with them if empty groups are shown while dragging only; (d) later, each when wanted.
- Resolution: all of (a)–(d) but a second level of grouping, which gets its own ADR when wanted (about 4–6 units with its design, against about 6–8 for the rest together). Written as an amendment to ADR 212 at the start of the next session, proposed with the details it has to settle, then built unit by unit, each reviewed, and ending with a third independent user test.

## OQ-32 What ADR 212's third user test asks of grouped views

- Status: answered (the owner, 2026-11-21): (a), (b) and (c) as recommended; ADR 212's amendment of 2026-11-21, points 12–14.
- Raised: 2026-11-20, the third independent user test (`docs/backlog.md` B-175–B-180; two of its bugs fixed: two options alike, 47fc8b8; and the rc.17 unit's reminders aside).
- (a) **Unfolding one group by keyboard** (B-175). Options: ⌥⇧→ with the selected task's group open unfolds the nearest folded group above the selection, so fold then unfold is undone; or a fold keeps a cursor on its heading (headings selectable, a bigger change to the list's cursor); or ⌥⇧↓ ⌥⇧↑ stop at folded headings. Recommendation: the first: small, and the keys stay as they are.
- (b) **A drop on another group's rows in a view sorted by a field** (B-176). Options: as now, it nests under the row (decision 4); it sets the value alone, as a drop on the heading does, the task keeping its parent; or the hint and toast only say "Moved under …". Recommendation: the value alone: a sort places the task anyway, and nesting by accident moved it out of its project.
- (c) **The preview** (B-178): every heading with up to 3 rows each, rather than the first 12 tasks. Recommendation: yes, since the preview is there to show the grouping and its order.


## OQ-33 Is a repeat that gives a task its first do date a decision (ADR 216)?

- Status: resolved (by owner, 2026-11-21, in conversation: "Yes, a repeat processes it")
- Raised: 2026-11-21, building ADR 216. Setting a repeat on a task with no date of its own gives its anchor one (`setRepeat`, a typed repeat on a new task; [DATA-53]). ADR 216 lists a do date given "whichever way", and a series moving forward as no decision ([DATA-65]); it doesn't name a repeat's first date. As built, it isn't one: the task keeps its Inbox flag (`[FILT-24] [CMD-20] [CMD-60]` in `packages/core/src/commands/inbox.test.ts` expects it, and `setRepeat` is classified so in `tests/integration/decision-operations.test.ts`).
- Options: (a) as built: a repeat is a decision about recurrence, not a do date; (b) a repeat that writes the anchor's do date processes the task, as a do date given does. Recommendation: (b), since the task then shows in Today or Upcoming like any dated one, and staying flagged reads as unprocessed there (the owner's complaint that led to ADR 216).
- Resolution: (b). A repeat that gives a task its do date is a decision: it processes an Inbox task and, by itself, takes it out of Someday, as any do date given does. ADR 216's amendment, point 5.

## OQ-34 Two loose ends of ADR 216 as built

- Status: resolved (by owner, 2026-11-21, in conversation: "Name where it went"; "Yes, same as any date change")
- Raised: 2026-11-21, fixing the review of ADR 216's build (a repeat's first do date made a decision, ADR 216's amendment, point 5).
- (a) **The toast of a new task in a view that can't hold it** ([CMD-20]). Typed with a do date, a tag or (now) a repeat there, the task is created processed ([DATA-63]: the Inbox was only its default), yet the toast still says "Added to Inbox: <View> can't hold new tasks" (`packages/core/src/commands/task-entry.ts`; `[FILT-24] [CMD-20] [CMD-60] [DATA-63]` in `packages/core/src/commands/inbox.test.ts` shows it). Options: as now; "<View> can't hold new tasks" alone when the task isn't left in the Inbox; or such a task keeps the Inbox (the view's refusal counts as asking for it). Recommendation: the second: the toast then says only what happened, and the task is where any task typed with a date goes.
- (b) **A repeat set on a task that has a do date of its own** moves that date ([DATA-53]). As built it decides nothing (point 5 names a task with no do date of its own), while editing that date by hand is a decision ([DATA-63]: a date that differs counts). It matters only for a task holding a date beside the Inbox or Someday it asked for, or data from before ADR 216. Options: as built, like a series moving forward; or a decision, like any date changed. Recommendation: as built: setting a repeat re-dates a task already decided, as its series moving forward will.
- Resolution: (a) the toast names where the task went, as other new-task toasts do ("Added to Upcoming: <View> can't hold new tasks"); (b) a repeat that moves a do date the task already has is a decision too, as any do date given or changed. ADR 216's amendment, point 6.

## OQ-35 Should a merge import take a property the account already has?

- Status: answered (by owner, 2026-11-25, in conversation: "I meant (b) as per your recommendation"): (b); built (the owner, the same day: "let's make the rename part of the import's own step, so undo covers it") as one toast after the import naming the property renamed, the [DATA-39] rename written in the import's own undo step, so Undo reverts both
- Raised: 2026-11-24, B-180's cause. A merge import keeps the file's ids ([EXP-03]); a property in the file whose key the account already has, made with another id, is a twin ([DATA-39]): the lower id keeps the key, by chance the file's or the account's, the other becomes `priority_2`, and its values stay with it. So after importing another account's export into one that has its own Priority, about half the time every imported task shows "No value" for Priority, and its priorities sit under "Priority (2)". A new account seeds no properties, so a person importing into a fresh account never meets it.
- Options: (a) as built; (b) the import's confirmation says it beforehand ("Priority is already here: the file's becomes “Priority (2)”"); (c) a property of the file with a key and type the account has is taken as the account's: its values written to the account's property, its options matched by label (a label the account lacks added), the file's property not imported.
- Recommendation: (b) now (one sentence in the import's summary, no change to what is written), (c) only if importing between accounts becomes something people do; (c) changes [EXP-03]'s "keeps ids" and needs an ADR and a sync review.

## OQ-36 Should a task holding a value this version can't read say it needs attention?

- Status: answered by the owner (2026-12-28, in conversation): (b), for every value the readers set aside, not only imported ones. Raised by him 2026-12-07, answering 4c-2's plan review on imports ("Possible to leave it, but tell the user that the item needs attention? I think that would be the more honest UI"). Next, once the work before it is done (the planned launch dropped, the owner, 2026-12-29): rendered options and a fresh critique, then an ADR; they settle whether a list row marks such a task too (an unreadable status shows as open in the list, where a person acts on it), not only the detail pane's field.
- Raised: 2026-12-07, building ADR 251. Once repairs never rewrite a value this version can't read, such a value stays as stored and reads quietly as something else: an unknown status as open, an unreadable instant as no time, a property value of an unknown shape as none. They arrive by sync from a newer version, by an import of a hand-edited file, or by damage. Imports keep accepting an unreadable instant (as today), so its time shows only after an edit.
- Options: (a) as built: read quietly; (b) the task says so where its value would show (the detail pane's field, "This value can't be read by this version"), with no list of its own; (c) (b), and a count in Diagnostics or after an import ("2 tasks have values this version can't read"), each findable by a filter.
- Recommendation: (b), for every such value, not only imported ones (one rule: a value the readers set aside is shown as set aside), designed with rendered options before an ADR; (c)'s import line if imports of hand-edited files turn out to happen. Not part of Phase 8's core unit; 4c-2 leaves imports as they are.

## OQ-37 Should the agent's daily check for a newer version have an off switch?

- Status: answered (the owner, 2026-12-09, in conversation: "OQ-37: (b)"): `cinnabar-agent updates off|on`, on by default; and the same for the Mac app's own check (ADR 254 decision 5)
- Raised: 2026-12-09. ADR 253 decision 4 has every installed agent read its feed once a day: a request to the project's website, forwarded to GitHub, which sees the machine's address and the agent's version. Neither the ADR nor its plan lets the person turn it off (a VPS that should make no outside request but the relay's, a person who wants none).
- Options: (a) no switch: the request is small, named in the spec and the README; (b) `cinnabar-agent updates off|on`, one setting in the installation's settings, `status` saying which; (c) (b), and off by default.
- Recommendation: (b). Cheapest (a); cleanest (b): the person decides what their machine asks for, as the app's own update check is named in its settings, and (c) would leave most installs never told of a fix. It doesn't hold units 1–3 of ADR 253; it is unit 4's.

## OQ-38 Which app release does the agent's stored-forms gate check against?

- Status: answered (the owner, 2026-12-09, in conversation: "For OQ-38, also (b)"): the gate checks against a recorded "every native app is on X" mark (ADR 254 decision 2)
- Raised: 2026-12-09. `release:agent` checks a commit against the latest *app release on GitHub*, the Mac's (`v…`), and writes "Works with Cinnabar <it> and later". ADR 240 decision 4 waits for the native apps, and the iPhone's App Store version can lag the Mac's (0.11.0 is in review today, the iPhone on 0.10.x): an agent writing a form only 0.11.0 reads would pass, while iPhones still on 0.10.x set it aside.
- Options: (a) as built: the Mac's release, the notes' line saying so; (b) a recorded "every native app is on it" mark, which the person sets once the iPhone's version is live (as the web deploy already waits for it), and the gate checks against that release; (c) (b) and the web app's deploy too.
- Recommendation: (b). Cheapest (a); cleanest (c); (b) because the iPhone is the one native app that lags, the web deploy already waits on the same event by hand, and one recorded mark serves both later.

## OQ-39 Should a task be able to be a note?

- Status: open
- Raised: 2026-12-15, by the owner, thinking out loud about Griply, Things 3 and Todoist: an atomic note in the tree, like a task without a checkbox and rendered differently (a life vision written as text, not a to-do). Not a separate kind of object: a second copy of the tree, sync, undo, the Trash, import, views and the agent's tools. If anything, a task kind that can't be completed, designed from one principle ("a note is never open, never done, never counted"), from which the cases follow: filters (`open`, `done`), counts and B-266's progress, Today and the Inbox, *Complete subtasks?*, dates and repeats, converting either way (a done task too), older apps (a stored form they must read tolerantly, ADR 251, its web deploy gated by the native apps' mark, ADR 254), and the agent's tools.
- Recommended (not decided): decide after the owner's two-week Griply-like experiment (`~/Documents/cinnabar-life-planning-howto.md`, outside the repo), by whether a checkbox on a Vision bothered him in use; if it did, the task kind, after B-266. Cheapest meanwhile: a Vision is a task with notes, kept out of task views by `level = Vision`.
