# 040. Editing a task in its row: a second click, with quick entry and its fields as tints

- Status: accepted (by owner, 2026-09-30); amended by ADR 072
- Date: 2026-09-30
- Amends: ADR 039 decision 1 (quick entry now also applies when editing a task in its row), [UI-06] (how the inline edit opens and what it shows)

## Context

Changing a title with the mouse takes a double-click (which opens the detail pane), a move to the pane and a click in its title field. `Enter` already edits the title in the row ([UI-06]), but nothing does that from the mouse. The owner asked for Finder's behaviour: click to select, click again to edit in place, and for that editor to be the quick-entry field (ADR 039), with the current title filled in and the task's fields shown as tints.

ADR 039 limited quick entry to new tasks, because re-reading a saved title could turn old text into fields ("Plan trip next week" would suddenly get a do date). A rule removes that risk: the saved title is plain text, and only what's typed during the edit is read.

Settled in conversation on 2026-09-30: removing a field's tint clears that field; clicking a field's tint edits its value; this ADR is built after ADR 039.

Settled by the owner on 2026-09-30, when the build started (both were left open above): the tints sit after the text, outside it, and the keyboard reaches them with `→` (decision 4); clicking a tint turns it into `/<field> ` typed at the end of the text, which opens that field's completion, and dates get a completion list of their own, in the entry row too.

## Decision

1. **Opening it.** A click on the title of the one selected task, once it's clear no second click follows (the same wait as [UI-55]), opens the row editor. `Enter` opens the same editor. A double-click still opens the detail pane. A click on the checkbox, the disclosure chevron or a tag chip does what it does today. Starting a drag doesn't open it. With several tasks selected, a click keeps [UI-55]'s meaning.
2. **What it shows.** The task's title as plain text, then its own fields as tints, in a fixed order: tags, do date, due date, deadline, Someday, then custom properties in Settings order. Inbox isn't shown (every capture has it; `E` and the detail pane handle it). Inherited values aren't shown: they aren't the task's own, and the detail pane shows where they come from ([UI-44]). A tint reads as quick entry would write it: `#calls`, `Fri 2 Oct`, `due Mon 5 Oct`, `priority P1`.
3. **What typing does.** The saved title is never parsed. Text typed during this edit follows ADR 039: markers anywhere, dates and field words at the end, tints, the summary line, click or Backspace to keep text as text. A typed value replaces the field's current value and its tint.
4. **Changing existing fields.** Backspace over a field's tint removes it, and Enter then clears that field. Clicking a field's tint opens that field's completion (options, dates) to pick another value. The tints come after the text, and the caret never enters them: at the end of the text, `→` highlights the first tint, `← →` move between them, `⌫` or `Delete` removes the highlighted one, and typing goes back to the text. Clicking a tint removes it and types `/<field name> ` at the end of the text, which opens the field's list: options and tags as in the entry row, and for dates a new list (Today, Tomorrow, the next days of the week, Next week) that the entry row gets too.
5. **Saving.** Enter, or clicking elsewhere, saves the title and every field change as one undoable step ([CMD-16]). `Esc` cancels all of it. A task that then stops matching the view lingers as any edited task ([UI-46]).
6. **While editing,** a refresh or a synced change never overwrites the field ([UI-53]).
7. The detail pane's title field stays plain text.

## Consequences

- One component serves creating and editing (built with ADR 039 so that it can show existing fields as tints).
- A single click on a selected task's title now does something after a short wait; the tests for [UI-55] and double-click must also check it doesn't open by mistake (patterns C, D and J: keys in two layers, fast input, do things twice).
- [UI-06] and ADR 039's scope change; new spec rules for opening, showing and saving.

## Revisit if

The click-again opens the editor by mistake too often (then: `Enter` and a hover pencil only), or long lists of tints make the row hard to read (then: show a count, "+3", that expands).
