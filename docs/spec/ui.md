---
areas: [UI]
phase: 2
---

# UI — "Paper"

Visual direction "Paper" (ADR 012). The mocks in `docs/design/` are reference; this file is normative. Where the UI departs from a mock, add a **Deviation** entry at the end of this file.

## Tokens

`packages/ui/tokens.css` is the single source of colors, fonts, radii and spacing. Tailwind v4 reads these variables.

```css
:root{
  --bg:#FBFAF7; --side:#F3F1EC; --pane:#FFFFFF; --ink:#1D1C1A; --mute:#6B675F;
  --line:#E6E2DA; --acc:#2E5BBA; --acc-soft:#E7EDF9; --row-sel:#E9EFFA; --nav-sel:#E6E2DA;
  --red:#AD3F28; --chip:#EFECE6; --star:#C98A12; --ok:#2F7D6D;
  --font-display:'Newsreader',Georgia,serif; --font-body:'Instrument Sans',system-ui,sans-serif;
  --font-mono:'JetBrains Mono',ui-monospace,monospace;
  --radius-row:8px; --radius-control:7px; --row-h:38px; --indent:28px;
}
[data-theme=dark]{ --bg:#1B1A18; --side:#151412; --pane:#201F1C; --ink:#ECE9E3; --mute:#A29D93;
  --line:#2D2B28; --acc:#86A6EE; --acc-soft:#24314F; --row-sel:#232C3D; --nav-sel:#2A2825;
  --red:#E58A73; --chip:#2A2825; --star:#E0A93A; --ok:#6FC2AE; }
```

- **[UI-01]** No raw color values (hex, rgb, hsl) appear in components or styles outside `tokens.css`. Enforced by stylelint/CI grep.
- **[UI-02]** The theme follows the system setting, with a manual override (light / dark / system) stored as local-only state.

## Desktop layout

- **[UI-03]** Sidebar is 248px wide and contains, in order: Quick find, built-in views, user sidebar groups, then "New view" and the sync status.
- **[UI-04]** The main list header shows the view title in the display serif at 38px, a date subtitle followed by how many tasks the view matches ("Monday, 28 September · 12 tasks"; the same count as the sidebar, without muted parents or leaving tasks), the filter summary pill, a quick-filter button (the "list filter" icon: lines getting shorter) and a view options button. The pill only shows the view's filter: clicking it does nothing, and it doesn't look like a button (ADR 030). The view options button opens the view editor; `/` opens it on the filter text. While a quick filter is on, the count reads "3 of 11 tasks" ([UI-59]). The title and subtitle never wrap or overlap. When the list is too narrow for everything on one line, the pill and the options button move to a line of their own under the title, and the pill's text is cut short with an ellipsis (the full filter is in its tooltip).
- **[UI-05]** The detail pane is 408px wide and collapsible. It contains a breadcrumb, the title (serif 26px), notes, Do date/Due/Deadline/Tags rows, a Properties section with "Edit fields", and a footer naming the last editor (e.g. "rescheduled by Hermes 2h ago").
- **[UI-06]** Details open in the right-hand pane on desktop; only the title is edited inline in the list (ADR 009).
- **[UI-07]** A row shows a circle checkbox, the title, then right-aligned chips. Each nesting level indents 28px, with a disclosure chevron in the gutter. The selected row uses `--row-sel`.
- **[UI-56]** A title in the list wraps onto as many lines as it needs; it is never cut short. The chevron, checkbox, badges, chips and countdown ring line up with the title's first line, and a one-line row is as tall as before (`--row-h`). A word too long for the line breaks. In a list narrower than 560px (a small window with the detail pane open, or a phone), a row's chips move to a line under its title, starting where the title starts; rows without chips stay one line. In a wider list the title is never squeezed narrower than about 10 characters (or half the row); if a row still runs out of room, its chips wrap onto more lines, right-aligned. The title being edited inline stays on one line. (The drag preview and the ⌘K palette still show one line each.)

## Row chips

- **[UI-08]** Chip order on a row: overdue, open subtasks ([UI-10]), tags, `chip_props` (in the view's order), due, deadline. The overdue chip is a red "Overdue" shown for open tasks whose do date is before today ([VIEW-10]).
- **[UI-09]** Tags show as `#tag` in the accent color.
- **[UI-10]** The open-subtasks chip is a plain muted number: how many open tasks are below this one, at every level (subtasks, their subtasks, and so on; parents in between count too). It's the same in every view. Its tooltip and screen-reader label are "N open subtasks, at all levels"; when the view shows fewer of them (the others don't match its filter), they add how many it shows: "12 open subtasks, at all levels · 10 in this view". It doesn't appear when nothing below the task is open. (ADR 023)
- **[UI-11]** The deadline chip is always absolute, `Ddd D Mon` (e.g. "Sat 3 Oct"), in red with a flag icon. The year is appended when it isn't the current year.
- **[UI-12]** The due chip reads "Due Today", "Due Tomorrow" or "Due <Ddd>" when the date is within the next 6 days, otherwise "Due D Mon" (year appended when not the current year). An overdue due date is shown in red.
- **[UI-13]** Duration values format as "15m", "1h", "1h 30m".

## Tasks that stop matching

A view shows exactly what its filter matches. UI-14, UI-15 and UI-16 (the "Show N completed" row under a parent, its expanded state and the `completed_children` option) were removed by ADR 023; the IDs are not reused.

- **[UI-17]** A task that stops matching the current view because it was created ([UI-42]) or edited ([UI-46]) there stays in place, dimmed with "→ <destination>". (Completing, reopening and deleting are instant: [CMD-33], [CMD-23].) A ring beside it empties over 5 seconds; then the task leaves the view. Selecting the task doesn't pause the countdown. It pauses only while the task is being edited (its title is being renamed, or it is selected while a picker is open or a text field has focus) and restarts from full when editing ends. If the task matches again (undone, edited), the mark goes and it stays. Leaving the view ends every countdown at once. With reduced motion the ring doesn't animate. (phase 3) (ADR 019, ADR 021, ADR 025, ADR 036)

- **[UI-43]** Rows are always tasks ([FILT-14]). An ancestor shown for context, including the top-level task that starts a "by top-level task" group, is a normal task row, dimmed when it doesn't match: it can be selected, opened, completed, dragged and dropped onto. Only date groups (such as Upcoming's days) have headings. A dimmed row is visibly quieter than a match: regular weight (never bold), 14px text in the muted colour, a lighter checkbox (still at least 3:1 contrast), and plain-text chips instead of pills (e.g. "4 of 23"). (phase 3)
- **[UI-44]** Inherited values show on rows as muted chips (e.g. a parent's deadline on its subtasks). The detail pane shows them with their source, e.g. "Deadline: Sat 3 Oct (from CM-Todo development)", and lets you set the task's own value or clear it to inherit again. Settings → Properties shows "Inherited by subtasks" for each property ([PROP-17]). (phase 3)
- **[UI-45]** UI text says task, subtask, parent and branch; grouping by the top of the tree is "by top-level task" (in the filter pill and the view editor). (phase 3)
- **[UI-42]** A new task that doesn't match the view it was created in is marked with its destination: the first view in sidebar order that it matches, with its do date if it has one (e.g. "→ Upcoming · Tue 29 Sep"), or "→ no view" if none. When its countdown ends, a toast says "Added to <destination>". Undo during the countdown removes the task at once, without that toast. Typed values (quick entry, [CMD-42]) win over the view's add rules. (phase 3)
- **[UI-46]** An existing task that stops matching the view because of an edit made there (a do date, tag, Someday or other field; E; re-nesting it, or moving it under another task) is marked like a new task ([UI-42]): dimmed, with "→ <destination>", and leaves when its countdown ends, without a toast. Subtasks that stop matching with it (e.g. through an inherited field) are marked too. Moving a task to another view (dropping it on a sidebar view, or "Move to…" a view) and deleting it remove it at once; changes that arrive by sync never linger. (phase 3) (ADR 021)
- **[UI-47]** Every date picker (do date, due date, deadline and date properties) shows a month calendar under its text box and shortcuts. Weeks start on the week-start setting ([DATA-27]); today and the task's current date are marked. A date typed in the text box ([CMD-14]) shows its month in the calendar, with that day marked. Tab moves focus from the text box into the calendar, onto the typed date, the current date or today, in that order. There the arrow keys move by a day or a week, PageUp and PageDown by a month, Home and End to the start and end of the week, and Enter or Space picks the date. Shift+Tab goes back to the text box. Clicking a day picks it, and the arrow buttons change the month. Esc closes the picker. (phase 3) (ADR 022)
- **[UI-48]** When a selected task leaves the list, however that happens (its countdown ends, it's completed or reopened ([CMD-33]), it's moved to another view, it's deleted, a synced change or a filter edit takes it out), it's removed from the selection and the detail pane closes. The keyboard cursor moves to the row that took its place: the next row, or the previous one if it was last. If nothing else is selected, that row becomes the selection, so ↑ and ↓ carry on from there. This applies only to tasks that were in the list: a task opened from the palette that isn't in the view stays open. (phase 3)
- **[UI-49]** When two or more tasks are selected, the header's date line ends with how many: "Monday, 28 September · 11 tasks · 3 selected". "3 selected" is a button that opens the detail pane for them ([UI-51]), since a double-click selects a single task. (phase 3)
- **[UI-50]** Right-clicking a task row opens a small menu built from the command registry, each item showing its key where it has one: "New subtask" (`⇧N`), "Move to…" (`M`), "Pin as view" and, after a separator, "Delete task" (`⌫`). Right-clicking a row that isn't selected selects it first; right-clicking inside a selection of several tasks keeps it, and the menu then offers "Move to…" and, after a separator, "Delete N tasks". The menu has no "New task at this level": where that task appears depends on the view's sort ([CMD-29]), and the "New task" button and `N` / `⌘N` already cover adding a task. The menu is for the mouse; every item is also reachable from the keyboard, by its key or the command palette. Esc or a click elsewhere closes it. (phase 3)
- **[UI-57]** Right-clicking a view in the sidebar opens that view and a small menu for it, built from the command registry. Every view: "Edit view…", "Unpin from sidebar" and, after a separator, "Delete view"; a built-in view also has "Reset view to default" after "Edit view…" ([VIEW-02]). Every item is also in the command palette, for the view that is open. Esc or a click elsewhere closes the menu. (phase 3)
- **[UI-51]** With two or more tasks selected, the detail pane (opened with `Space` or the "N selected" button) shows "N tasks selected" and the fields that can be set on all of them at once: Do date, Due, Deadline, Tags and the properties. Each shows the shared value, or "Mixed" where they differ; choosing a value applies it to all ([CMD-25]). Below them: Complete ("Reopen" when all are done), Move to… and Delete, each for all the selected tasks. Title and notes aren't shown. (phase 3)
- **[UI-52]** The entry row ([CMD-27]) is a text field at the new task's indent, with an empty checkbox circle and the placeholder "New task" ("New subtask" under a parent). It is focused, and the list scrolls to keep it in view. Once a title is typed, a muted hint at the right end of the row reads "⏎ done · ⇧⏎ add another" ([CMD-27]); screen readers hear it as the field's description. The hint is left out in a list narrower than 560px ([UI-56]). (phase 3)
- **[UI-68]** Quick entry in the entry row ([CMD-36]). Each recognised part of the text is tinted as it's typed (one accent tint for every kind; a `/field` is tinted as soon as its name matches). Once anything is recognised or kept as text, a muted line under the row says what Enter will create: "Creates “Call mum” · Do Thu 1 Oct · Due Fri 2 Oct · Deadline … · #calls · Someday · Priority P1 · Estimate 1h", in that order (dates, tags, Inbox and Someday, then properties in Settings order), with "· “May” kept as text" for each part kept as text ([CMD-41]); with no title left it says "Needs a title" instead. Hovering a tint shows "Click to keep as text". The completion list ([CMD-43]) opens under the word being completed, like the pickers' lists. Screen readers hear the summary line as part of the field's description. (phase 3) (ADR 039)
- **[UI-53]** A refresh, whether after the user's own save or when a synced change arrives ([SYNC-03]), never discards what the user is in the middle of: text being typed in any field, an open picker or menu, a pending confirmation, the entry row, the selection or the open detail pane. Only data changes show; the user's unfinished input stays. (phase 3)
- **[UI-54]** Selected tasks look like one selection made of separate tasks: each selected row has its own highlight, adjacent selected rows are 2px apart, and the corners where they meet are only slightly rounded, so a run reads as one group with its outer ends fully rounded. Task titles in the list can't be selected as text (clicks, shift-clicks and drags select tasks, never text); text fields (rename, the entry row) work as usual. (phase 3)
- **[UI-55]** Double-clicking a task that's part of a selection of several opens the detail pane for all of them ([UI-51]) and keeps the selection. A single click on one of them selects just that task, once it's clear no second click is coming; a click on another row before then (e.g. a ⇧-click to select a range) counts from that task, as if the wait were over. (phase 3)

## Drag and drop

- **[UI-18]** While re-nesting: a dashed placeholder at the origin, a floating ghost, a blue drop line at the target depth, and the target parent highlighted with a "new parent" label. (phase 3)
- **[UI-19]** While dragging over the sidebar: valid drop-target views get an outline and a callout listing the effective changes; invalid views fade to 38% opacity with a ⊘ icon; a hint pill is shown at the bottom. (phase 3)

## Screens for v1

1. **Main list** for any view. Mocks: `paper-today-desktop`, `paper-drop-on-view`, `paper-drag-renest`.
2. **Detail pane.**
3. **View editor.** Mock: `paper-view-editor`.
4. **Settings → Properties.** Mock: `paper-properties`. Behaviour in [properties.md](properties.md).
5. **Settings:** general (week start, theme), sync and devices (mnemonic, linked devices, relay URL), export/import. Only preferences: Help and the Trash have their own screens (ADR 033).
6. **Onboarding.**
7. **Phone.** Mock: `paper-today-iphone`.

- **[UI-20]** The view editor has Builder and Text tabs that both edit the same filter (ADR 034). (phase 3)
- **[UI-21]** The view editor has a Filter section, a Layout section (List active; Board and Calendar shown disabled as "later"), a Display section (group, sort with its "Sort subtasks too" option, hierarchy mode, row chips), where the field lists for filters and sorts include custom properties, shown by name, and drop/add rules with validation and a live preview. (phase 3)
- **[UI-41]** Under the Text tab's field, "Show SQL" reveals the filter compiled to SQL over `tasks_v`, read-only and selectable, with the note that dates are filled in as of today; "Hide SQL" hides it again. Raw SQL is written in the text itself, as `sql:"…"` beside other conditions ([FILT-19]); the Builder shows such a part as one "custom SQL" condition, and inverted drop rules don't come from it ([INV-17]). (phase 3)
- **[UI-22]** General settings include week start (default Monday) and theme. (phase 3)
- **[UI-64]** The Settings header is the title "Settings" with the section tabs (General, Views, Properties, Tags, Data) on the line below it, left-aligned with the title; the active tab shows the section. The title never changes, so the tabs stay in the same place whichever is chosen. (phase 3)
- **[UI-58]** Settings → Views is a list and a panel, like Settings → Properties ([PROP-19]). The list shows every view by name, under two headings: "Yours" (a subheading for each sidebar group, ungrouped ones under "Saved views", then "New view") and "Built-in" (then "Restore built-in views", which brings back any deleted ones, [VIEW-02]). A view that isn't in the sidebar says "not in sidebar" beside its name, so none is lost. One view is selected (the first when the tab opens, or when the selected one goes); `↑ ↓` move through the list. The panel shows the selected view: "Your view" or "Built-in view", its name, "Shows" with its filter, an "In sidebar" switch ([VIEW-16]) with where it sits (its sidebar group, or its `⌘` number), "Edit view…" (opens the view and its editor; Save, Cancel or `Esc` there come back to Settings → Views, with that view selected, and so does "New view"), then, at the bottom, "Reset view" for a built-in view and "Delete view" ("Deletes the view, not its tasks"). Reset and Delete ask once more ("Reset Today", "Delete Today") before acting. The switch, Reset and Delete run the same commands as the sidebar menu ([UI-57]) and can be undone. With none of your own yet, "Yours" says how to make one. (phase 3)
- **[UI-65]** Settings → Tags (ADR 038) is a list and a panel, like Settings → Views ([UI-58]). The list shows, alphabetically, every tag that some task outside the Trash has, as `#tag` with how many such tasks have it; a tag that breaks [DATA-38] says what's wrong beside it ("contains a space"). With no tags, it says how to add one. One tag is selected (the first when the tab opens, or when the selected one goes); `↑ ↓` move through the list. The panel shows "Tag", the `#tag`, how many tasks have it and how many of those are done, a "Show tasks" button ([UI-66]), the views whose filter or drop rules mention the tag ("No view mentions it" otherwise), a Rename box and a Delete box. **Rename**: a field holding the name; Enter or the button renames the tag on every task that has it, those in the Trash included. The new name is normalised ([DATA-08]) and checked ([DATA-38]), with the error under the field. When it is another existing tag, the button says "Merge into #other", and each task ends up with that tag once. The toast says "Renamed #wrk to #work · 7 tasks · Undo", and the new name is selected. **Delete…** asks once more ("Delete #work from 7 tasks"), then removes the tag from every task that has it, the Trash included; the toast says "Deleted #work from 7 tasks · Undo". Neither changes a view: a view or drop rule that mentions the old tag keeps it, which is why the panel lists them. (phase 3)
- **[UI-66]** A tag chip, on a row ([UI-08]) or in the detail pane's Tags row, is a link to its tasks (ADR 038): clicking it opens All tasks with the quick filter set to the tag (`#work`, [UI-59]), done tasks included. When All tasks has been deleted, the open view is filtered instead. A click on a tag chip only does this: it doesn't select the row, start a drag or open the task; clicking elsewhere on the row selects it as before. Its tooltip says "Show tasks tagged #work". The detail pane's Tags row shows each tag as such a link, then a "+" button that opens the tag picker (the row says "Add tags" when there are none). (phase 3)
- **[UI-67]** Clicking a view in the sidebar always shows that view's list: it closes whichever screen is open in its place (Settings, Help, the Trash or the view editor). When the view editor holds changes that weren't saved, it asks first, where its Save and Cancel buttons are: "Discard your changes to “<view>”?" ("Discard this new view?" for a new one) with "Keep editing" (which has the focus; `Esc` does the same) and "Discard" (then the clicked view opens). An editor without changes closes at once. (phase 3)
- **[UI-59]** Quick filter (ADR 030). `F` or the header's quick-filter button opens a tinted bar between the header and the list, with the cursor in its field. The empty field's placeholder says that any filter works, with a few different kinds as examples, and that words search titles: "Any filter (#calls, do <= today, priority >= P2, …) or words from a title". The list then shows only the tasks that match the view's filter *and* the typed filter, with the view's own sort, grouping and hierarchy mode, updating as you type. Text that parses as a filter is used as one; text that doesn't, and has none of the filter language's symbols (`& | ( ) ! # : < > = ≤ ≥ ≠` or quotes), searches titles (`call mum` means `title contains "call mum"`, ignoring case), and the bar says so; other text that doesn't parse yet keeps the last filter that did and says "Not a filter yet"; hovering that note shows why (the parser's message, e.g. "Unknown field …"). The bar shows "N of M tasks", "Save as view" and a close button, and the header's count reads "N of M tasks" too; the sidebar's count doesn't change. `↓` moves from the field into the list; `Esc` in the field, the close button, or leaving the view clears and closes the quick filter. It is never stored or synced. "Save as view" opens the view editor for a new view whose filter is `(<view's filter>) & <typed filter>`, with the open view's display settings and the name "<view> · <typed text>". Tasks that stop matching the typed filter linger as usual ([UI-46], [UI-42]); one that still belongs to the view is marked "→ hidden by the quick filter". Drop rules, drag and drop and "Move to…" ignore the quick filter. (phase 3)
- **[UI-60]** Help. A Help screen (ADR 033; it used to be a section of Settings), opened by the Help icon in the sidebar's footer, has vertical tabs, one per read-only page, laid out like Settings; there are two pages. **Filter syntax** explains the filter language: combining (`&`, `|`, `!`, brackets), status words, dates, tags and properties (`priority = P1`, not `P1` alone), the tree, titles (plain words only in the quick filter), raw SQL (`sql:"…"` with the columns it can name and the date names of [FILT-19]) and common pitfalls; the examples in it are checked by a test, so they can't go stale. **Keyboard shortcuts** lists every key, grouped (Anywhere, Views, Moving around, Creating, Changing tasks, In the Trash), built from the command registry plus the entry row's keys ([CMD-27]), so it can't go stale either. The quick filter's "Syntax" link (next to "Not a filter yet", [UI-59]) and ⌘K "Filter syntax" open the Filter syntax page in the right-hand pane, beside the list, so you can read it while typing; × or `Esc` closes it, and opening a task's details replaces it. `?` opens Help → Keyboard shortcuts; `Esc` or its close button returns to the view. Nothing on these pages is clickable except their navigation. (phase 3)
- **[UI-61]** Key hints. Every control you can click whose action has a key shows that key: menus and the command palette show it at the right of the item (in the palette, a pinned view shows its `⌘` number, [CMD-31]); buttons, fields and other controls show it in their tooltip, as "Name (key)" (e.g. "Delete task (⌫)", "Do date (D)"). The keys come from the command registry, so a hint can't disagree with the key that works. (phase 3)
- **[UI-62]** The sidebar's footer shows, after the sync status, three icons: Help ([UI-60]), Trash ([UI-63]) and Settings, each with its name in the tooltip ("Help (?)", "Trash", "Settings (⌘,)"). The Trash icon has a small grey badge with the number of rows in the Trash ([UI-63]), "99+" above 99, shown only when the Trash isn't empty. The icon of the open screen is highlighted. The footer doesn't scroll with the views. (phase 3)
- **[UI-63]** The Trash screen (ADR 033) replaces the list. Its header says "Trash" and how many rows it holds, with an "Empty trash" button. Each row is one deleted branch: its title, "and N subtasks" when it has any, and when it was deleted ("Today 14:05", "Mon 28 Sep"); rows are newest first, and tasks deleted before the Trash existed come last as "Deleted earlier". A row has Restore and "Delete forever" buttons, shown on hover and on the selected row, and the same two in its right-click menu. Clicking a row selects it; `↑ ↓`, `R`, `⌫` and `Esc` work as in [CMD-32]. An empty Trash says "Nothing in the Trash". Restoring shows "Restored “Plan trip” · Undo", deleting forever "Deleted “Plan trip” forever · Undo". (phase 3)
- **[UI-23]** Onboarding offers "create a new account", which shows the mnemonic and requires the user to confirm it, or "restore from a mnemonic"; both then ask for the relay URL. (phase 4)
- **[UI-24]** Phone: a view list screen; a view screen with a large serif title, 46px rows and a floating + button; task detail full screen. (phase 5)
- **[UI-25]** Phone quick-add sheet reads its text with the same quick entry as the desktop's entry row ([CMD-36]–[CMD-43], [UI-68]), e.g. `Call mum tomorrow #calls priority P2` (ADR 039; the `!p2 ~15m` syntax planned before is dropped). (phase 5)
- **[UI-26]** Phone gestures: swipe right completes, swipe left opens "Move to…", long-press starts a drag. (phase 5)
- **[UI-39]** The iPhone app is the web build installed from Safari as a PWA: a web manifest (name from `APP_DISPLAY_NAME`, icons, standalone display) and a service worker that caches the app shell, so the app launches offline after the first visit (ADR 016). (phase 5)
- **[UI-40]** The web build requests persistent storage (`navigator.storage.persist()`) on first launch and shows in Settings whether it was granted. (phase 5)
- **[UI-27]** On phone the deadline chip shows the weekday only (e.g. "Sat") when within the next 6 days, else `D Mon`. (phase 5)

## Components

AppShell, Sidebar, SidebarLink (drop target), ViewHeader, FilterPill, TaskList (virtualized with TanStack Virtual), TaskRow, Checkbox, Chip, DisclosureChevron, DragGhost, DropLine, DetailPane, FieldRow, PropertyEditor (one per type), DatePicker, TagInput, Combobox, CommandPalette, Toast (with Undo), ViewEditor (+ ConditionRow, ConditionGroup, RuleRow), PropertySettings, QuickAddSheet.

- **[UI-28]** Every component has a Histoire story in light and dark, covered by visual regression snapshots. (manual: snapshot updates need a `visual-change:` line in the commit message)
- **[UI-29]** TaskList is virtualized (TanStack Virtual).

## Accessibility

- **[UI-30]** The task list uses the ARIA tree pattern: `role=tree`, `treeitem`, `aria-level`, `aria-expanded`.
- **[UI-31]** Keyboard focus is always visible. In the task list, the keyboard cursor (the outlined row that ↑ and ↓ move from) shows whenever the keyboard is being used on the list; a mouse click in the list hides it until the next key.
- **[UI-32]** Touch hit targets are at least 44px. (phase 5)
- **[UI-33]** Text contrast is at least 4.5:1 in both themes.

## Notifications (Phase 6, nice to have)

- **[UI-34]** Local notifications only (`tauri-plugin-notification`), scheduled from `do_date + do_time` and from deadlines (morning of). (phase 6)
- **[UI-35]** Notifications are rescheduled on app start and after sync. (phase 6)

- **[UI-38]** The iPhone PWA shows no notifications in v1: iOS web apps can't schedule local notifications, and there is no push server (ADR 016). The user-facing docs say so. (manual: confirm the user docs state it)

There is no push server. On desktop, reminders fire only for tasks the device has already synced; the user-facing docs must say so.

## Performance

- **[UI-36]** With 10,000 tasks at depth 8, opening a view takes under 100ms on an M-series Mac. (phase 1)
- **[UI-37]** With the same dataset, typing into the filter box re-queries in under 50ms. (phase 1)

## Deviations

- `paper-drop-on-view`: the callout shows `do → Mon 28 Sep`; spec says the task already matches This week, so the drop is a no-op ([DROP-05]).
- Detail pane, bulk pane and the do-date picker: the do date is labelled "Do date", not "When" as in `paper-today-desktop`, to match its tooltip, the "Set do date" command and the `do` filter word (owner's choice, 2026-09-30). The due row stays "Due", so the two look different at a glance.
- `paper-view-editor`: the editor has Builder and Text tabs; the mock's SQL tab is gone (ADR 034).
- Settings → Views has no mock; it follows `paper-properties` ([UI-58]).
- `paper-properties`: the list shows your properties before the built-in fields, not after, to match Settings → Views ([PROP-19], owner's choice, 2026-09-30).
- Sidebar: the selected view's count is drawn in `--ink`, not `--mute` as in the mocks, because muted text on `--nav-sel` is 4.36:1 in the light theme, below [UI-33]'s 4.5:1.
