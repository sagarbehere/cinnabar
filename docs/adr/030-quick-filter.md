# 030. A quick filter narrows the open view; the filter pill only shows the filter

- Status: accepted (by owner, 2026-09-29), with option B; amended by ADR 193 (no filter pill on the phone)
- Date: 2026-09-29

## Context

A filter exists only as part of a view ([VIEW-04], ADR 008), so looking at "Today, but only #work" today means editing Today or making a new view. The owner asked for a quick filter: type a filter into a field and see the matching tasks at once.

Two related questions came up:

- **Should a filter exist on its own, apart from a view?** No. A view is a filter plus how to show it; a view that isn't pinned to the sidebar is in effect a saved filter, and Settings → Views lists them ([UI-58]). A separate filter object would be a second thing to name, store, sync and explain, with no case that needs it. If reusing one filter inside another is ever needed, a filter term that refers to a view (e.g. `view:"Work"`) can do it without a new object.
- **Should the filter pill do double duty?** Clicking the pill and clicking the view options button both open the same view editor. The owner found that confusing and decided that the pill should only show the filter, and only the options button should open the editor.

Everything the quick filter needs exists already: the filter parser and compiler, the live query, and the task count.

## Options considered

Where the quick filter lives in the header (rendered for the owner in three states: not in use, in use, and in use in a small window with the detail pane open):

- **A. A field beside the pill.** A search icon next to the options button; while in use it becomes a text field between the pill and the options button, with "Save as view" after it. Compact, but in a narrow list the pill shrinks to its icon.
- **B. A bar under the header.** The same search icon; while in use a tinted bar across the top of the list holds the typed filter, "3 of 11 tasks", "Save as view" and ×. The pill keeps its full width, the field has room, and the tint says plainly that the list is narrowed. It takes one row of height, only while in use. On a phone it becomes a full-width bar.
- **C. Typed into the pill.** The pill gains an accent-coloured `& <typed text>` at its end. The whole pill then reads as the filter being shown, which is exactly what "Save as view" would save. But in a narrow list the view's own filter is cut to a few characters, editing inside a pill with cut-off text is fiddly, and the line between "what the view is" and "what I'm looking at now" blurs.

## Decision

**Option B** (owner's choice), with the following behaviour.

- **The pill only shows the filter** (owner's decision). It no longer opens anything and doesn't look clickable; its tooltip still shows the whole filter. The view options button opens the view editor, and `/` still opens it on the filter text.
- **Starting.** `F`, or the search icon in the header, opens the quick filter with the cursor in its field. It is a command, so it is in the palette too.
- **What it matches.** The list shows the tasks matching the view's filter *and* the typed filter, with the view's own sort, grouping and hierarchy mode. The list updates as you type; while the text doesn't parse yet, the list keeps the last filter that did.
- **Plain words search titles.** Text that isn't a filter is read as a title search: `invoice` means `title contains "invoice"`. The field shows how it read the text when that isn't obvious.
- **The count.** The header says "3 of 11 tasks" while the quick filter is on. The sidebar's count is unchanged.
- **Keys.** `↓` moves from the field into the list, so the usual list keys work on the narrowed list. `Esc` clears the quick filter and closes it. Leaving the view clears it too.
- **Temporary.** The quick filter is never stored or synced. It belongs to the open view only.
- **Save as view.** Opens the view editor for a new view: the filter is `(<view's filter>) & <typed filter>`, the display settings are the open view's, and the name is "<view> · <typed text>" to be changed.
- **New tasks while it is on.** Created as in the view ([CMD-10]). A new task that doesn't match the typed filter lingers with "→" like any task that doesn't belong ([UI-42]), so it doesn't vanish without a trace.

## Consequences

- The header gains one icon button; the bar appears only while in use.
- A narrowed list can be mistaken for missing tasks. The tinted bar, the "3 of 11" count and clearing on leaving the view are there to prevent that.
- Spec changes: [UI-04] (the pill no longer opens the editor; the search icon), [VIEW-04] (the pill shows the filter), a new UI rule for the quick filter, a new command with `F` in the keymap ([CMD-07]), and title search for plain words in the quick filter only (the filter language itself doesn't change).
- The drop rules, drag and drop and "Move to…" ignore the quick filter; they act on the view.

## Revisit if

The owner often wants the same narrowing again (then saved views, not the quick filter, are the answer, and "Save as view" may need to be faster), or plain-word title search clashes with filter keywords often enough to confuse.
