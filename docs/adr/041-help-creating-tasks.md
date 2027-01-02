# 041. A "Creating tasks" Help page: quick entry, the values each type accepts, editing in the row

- Status: accepted (by owner, 2026-10-01, after a rendered mockup; ways in reduced in conversation); amended by ADR 268 (dates at the start)
- Date: 2026-10-01
- Amends: [UI-60] (Help gets a third page)

## Context

Quick entry (ADR 039) and editing in the row (ADR 040) read a lot from typed text: `#tags`, `/fields`, dates, durations, options, yes/no. What each kind of value accepts is written down only in the spec ([CMD-21], [CMD-39], [PROP-20], [DATA-38]). In the app there are only placeholders ("15m, 1h 30m…", "tmrw, next fri, oct 5…") and the "Not a duration" note. Help has two pages, Filter syntax and Keyboard shortcuts; Filter syntax shows values as filters read them, which is a stricter language (`estimate < 60m`, not "1 hour"). The owner asked on 2026-10-01 whether the acceptable values are documented, and agreed that a Help page is worth having.

## Decision

1. **A third Help page, "Creating tasks"**, first in Help's tabs (before Filter syntax and Keyboard shortcuts), because it's what a new user needs first. Its sections:
   - **Quick entry:** `#tag` and `/field value` anywhere in the text; words at the end (a date is the do date, `due …`, `deadline …`, `<property> <value>`, `tag …`, `someday`, `inbox`); what gets tinted and the line under the row; a click or Backspace keeps a part as text; `/` and `#` open lists.
   - **In a view** (added by the owner on 2026-10-01, after the page was built): a task created in a view gets what the view needs, and a view's own rules can fill in more, "set if empty" working like a default.
   - **Values:** one row per kind of value (date, duration, number, select and multi-select, text, yes/no, tag), with examples that work and, in muted text, what doesn't ("no times yet", "no days or decimals", …).
   - **Editing in the row:** a second click or Enter; the saved title isn't read; `→` reaches the task's fields, `⌫` removes one, a click changes it; Enter saves, Esc cancels.
2. **The content is data in core**, like Filter syntax (`FILTER_HELP`): every example is run through the real readers (`parseQuickEntry`, `parseDatePhrase`, `parseDuration`, `tagProblem`) by a test, and every "doesn't work" example must fail, so the page can't drift from what the app accepts.
3. **Ways in:** Help itself, which the sidebar's Help icon and ⌘K "Help" already open (the owner found that sufficient: no separate ⌘K command, no link from the "Not a duration" note). Help opens on the page last shown, and on Creating tasks the first time. The `?` key still opens Keyboard shortcuts.
5. **The example at the top is live:** a sample entry read by the real quick entry, with its tints and its "Creates …" line, so its dates are always today's.
4. The same page serves the phone in Phase 5.

## Consequences

- New spec rules for the page and its ways in; [UI-60] lists three pages.
- When quick entry or a value type changes, the help data must change too, or its test fails.

## Revisit if

The page grows long enough that people don't read it (then: split Values into its own page), or the entry row needs inline hints instead (a "?" in the summary line).
