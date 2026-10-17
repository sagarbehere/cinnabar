# 022. `@internationalized/date` for the date picker's calendar

- Status: accepted (by owner, 2026-09-28); amended by ADR 072
- Date: 2026-09-28

## Context

The date pickers had only a text box and three shortcuts (Today, Tomorrow, Next week). The owner asked for a calendar ([UI-47]). Reka UI, already a dependency (ADR 018), has a headless, accessible `Calendar`: the ARIA grid, keyboard navigation, week start and locale. Writing our own would repeat that work. The browser's `<input type="date">` looks different in each engine, can't be styled with our tokens and doesn't match the app's keyboard model.

Reka's `Calendar` takes and returns `DateValue` objects from `@internationalized/date`. We store dates as `YYYY-MM-DD` text, so the picker has to convert both ways, which means importing that package directly.

## Decision

- Build the calendar from Reka UI's `Calendar` parts, styled with `tokens.css`, inside the existing picker (`packages/ui`, `DatePicker.vue`).
- Add `@internationalized/date` as a direct runtime dependency of `packages/ui`, pinned to the version Reka already installs (3.12.4). It is Adobe's date library (from React Spectrum), licensed Apache-2.0, which is compatible with the app's AGPL. It adds nothing to the install or the bundle, because Reka already depends on it.
- Only `DatePicker.vue` uses it: it converts with `parseDate` and `toString`, and today is passed in from the app's clock, so the fixed `?today=` date in tests keeps working.

## Consequences

- One more direct dependency to update, in step with Reka's range (`^3.5.0`).
- The calendar gets Reka's keyboard handling and screen-reader support.

## Revisit if

Reka drops `@internationalized/date`, or the calendar needs something Reka's `Calendar` can't do.
