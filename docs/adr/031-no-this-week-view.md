# 031. No built-in This week view

- Status: accepted (by owner, 2026-09-29); its migration is replaced by ADR 032; amended by ADR 090 (the retirement of This week is gone with the data it served)
- Date: 2026-09-29
- Amends: ADR 020 (the built-in views: no This week, so All tasks is ⌘7; linked 2026-10-15, R-33)

## Context

The built-in views were Inbox, Today, Upcoming, This week, Anytime, Someday, Logbook and All tasks ([VIEW-08], ADR 020). In daily use the owner found This week (`open & do in this_week`, grouped by do date) redundant: Upcoming, grouped by do date, already shows the days ahead, and Today shows everything due today or earlier.

## Decision

Remove the built-in This week view.

- It is no longer seeded. A migration ([DATA-36]) deletes the existing row whenever the app loads or refreshes its data, so it also goes after an import of an older export, which still contains it. Views don't own tasks: no task changes.
- The `this_week` date range stays in the filter language; your own views and the quick filter can use it.
- The ⌘ numbers of the views after it move up one: Anytime ⌘4, Someday ⌘5, Logbook ⌘6, All tasks ⌘7 ([VIEW-15]), then pinned views of your own.

## Consequences

- The sidebar loses This week's count, and "drop on This week" (do → today) goes; Upcoming as a drop target sets do → tomorrow.
- Once sync exists (Phase 4), a device still on an older version would seed the view again; the newer device's migration then deletes it again. Only one device exists today.

## Revisit if

The owner misses a week-at-a-glance view: a view of your own with `open & do in this_week` gives it back without a built-in.
