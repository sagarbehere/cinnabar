# Changelog

All notable user-visible changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Fixed
- Reopening a task you just completed (clicking its checkbox again, or Undo) now removes the strikethrough straight away, instead of only after leaving the view.

### Added
- The macOS app (Tauri): sidebar with the built-in views (Inbox, Today, Upcoming, This week, Anytime, Someday, Logbook) and counts, the task list grouped by project with nesting, chips (progress, tags, priority, estimate, due, deadline, overdue) and "Show N completed", and a detail pane for notes, dates, tags and properties.
- Keyboard-first operation: every action is a command in the ⌘K palette, with the default shortcuts (N, ⇧N, X, Tab/⇧Tab, D, ⇧D, ⇧L, #, P, ., M, /, ⌘1–9, ⌘Z/⇧⌘Z, ?), keyboard pickers and natural-language dates ("tmrw", "next fri").
- Undo for every change, with a toast.
- Light and dark themes following the system.
- Data is stored locally on the device (sync arrives in Phase 4).
- View editor: build a filter row by row, as text, or as SQL; choose grouping, sort, hierarchy, row chips and how completed subtasks show; see which changes a dropped task gets, with a check that they work, and a live preview. Open it from the filter pill, the view options button, / or "New view".
- Settings (⌘, or the gear in the sidebar): week start and theme; create, rename, retype and delete properties; export all data as JSON and import it back; the shortcut list.
- "Pin as view" turns a project into a sidebar view, in a group you pick or create.
- Drag and drop: drag a task to re-nest it (a drop line and the new parent show where it lands; move left or right to change depth), or onto a sidebar view to make it match that view, with a callout listing the changes. Views that can't take the task fade. Esc cancels; Undo reverts.
- Repository bootstrap: docs tree, ADRs, tooling.
