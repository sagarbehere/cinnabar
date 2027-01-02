# 039. Quick entry: tags, dates and properties typed or dictated with the title

- Status: accepted (by owner, 2026-09-30); amended by ADR 040 (quick entry when editing too); amended by ADR 268 (dates and repeats at the start too)
- Date: 2026-09-30
- Amends: [UI-25] (the phone's quick-add syntax, planned for Phase 5, becomes this one, on every device, from Phase 3)

## Context

A new task is created in the entry row ([CMD-27]) with its title only; dates, tags and properties are set afterwards in the detail pane or through pickers. The owner asked for a quick entry that takes them with the title, and whether natural language like Todoist's is possible. Todoist's quick add is a deterministic parser, not AI; the app already parses typed dates with chrono-node ([CMD-14], [CMD-21]).

Settled in conversation on 2026-09-30:

- Tags are written `#tag`, with completion.
- Plain date phrases count only at the end of the title, so "Pay May rent" stays a title. A plain date is the do date; `due …` and `deadline …` set the other two.
- Anything recognised can be turned back into title text: click its tint, or Backspace right after it.
- Custom properties are general (priority and estimate are ordinary properties, not built in). `/` at the start of a word opens a menu of fields with completion (chosen over `:` as easier to type and a familiar convention).
- Voice dictation can't use a menu, so fields can also be written as words at the end of the title: "… priority P1", "… tag calls".
- No per-property prefixes or short names: the menu completes names when typing, and full names are better words for dictation.

## Decision

1. **Where.** Quick entry reads the entry row's text when a task is created ([CMD-27]), for tasks and subtasks. Renaming an existing task ([UI-06]) doesn't parse anything.
2. **Markers work anywhere in the title:**
   - `#tag`: completion from existing tags as in the tag picker ([CMD-34]); several are fine.
   - `/field value`: `/` at the start of a word opens a menu of fields: Do date, Due date, Deadline, Tags, Inbox, Someday and every custom property. The menu matches a field's name or key as you type. After a field is chosen, the value follows after a space, with completion for a select's options and for tags. Inbox and Someday take no value (`/someday`). A value with spaces is picked from the list or written in quotes. The menu only inserts text; the result is the same as typing it out.
3. **At the end of the title, words work too** (for typing and dictation alike). Working back from the end, as long as each piece parses:
   - a date phrase: the do date (all or nothing, as [CMD-21]);
   - `due <date>`, `deadline <date>`;
   - `<field name> <value>` for any custom property, matching the whole name, including names of several words ("waiting on Ravi"), and only when the value is valid for the field: an existing option, a number, a duration, a date, one word (or quoted text) for text;
   - `tag <word>`, the same as `#word`;
   - `inbox`, `someday`.

   Case doesn't matter; a trailing full stop or comma (added by dictation) is ignored. Earlier in the title, these words are title text.
4. **What you see while typing.** Recognised parts are tinted in the entry row, and a line under it summarises the result: "Do Fri 2 Oct · Due Mon 5 Oct · #calls · Priority P1". Clicking a tint, or Backspace right after a part was recognised, turns it back into title text for this task.
5. **What Enter creates.** A task whose title is the text without the recognised parts ("Call mum"), with those fields set. Typed values win over the view's add rules ([CMD-10], [CMD-19]); a task that then doesn't match the view is marked with its destination as any new task ([UI-42]). The toast is unchanged ([CMD-30]).
6. **A time in a date phrase** ("tomorrow 5pm") stays in the title for now, so nothing is lost; it becomes the time when times of day arrive (ADR 035, Phase 4). Repeats ("every mon") wait for Phase 6.
7. **One parser, in core** (`packages/core`), used by the entry row now and by the phone (Phase 5) and anything else later, with the same rules everywhere. [UI-25]'s example syntax (`!p2 ~15m`) is replaced by this one.

## Consequences

- New spec rules for the parser and the entry row's display; [UI-25] and [CMD-27] amended.
- While the `/` or `#` completion list is open, it takes Enter, Tab, ↑ ↓ and Esc (Tab otherwise indents, Enter creates). Tests for keys handled in two layers and for fast typing (patterns C and D).
- A title that really ends in a date phrase ("Pay rent for May") has to be un-tinted by a click or Backspace.

## Revisit if

Dates at the end still catch titles too often, or dictation produces forms the word rules miss (then: OQ-18's local model as a fallback, or the Hermes agent).
