# 034. No SQL tab in the view editor; raw SQL lives in the text filter, with relative dates

- Status: accepted (by owner, 2026-09-30)
- Date: 2026-09-30
- Supersedes: [UI-20]'s "Builder, Text and SQL tabs" and [UI-41]'s editable SQL tab. Amends [FILT-11]: fragments may use named relative dates.

## Context

The view editor had three tabs. Builder and Text edit the same filter (a round-trip test keeps them equal). The SQL tab showed the filter compiled to SQL, with today's date written in, and editing it replaced the whole filter with a raw `sql` fragment. The owner noticed that this freezes every relative date: Upcoming's `do > today` became `"do_date" >= '2026-10-01'`, which would never move again. The editor warned about it, but it's a trap for exactly the power users the tab was for.

The text language already has the escape hatch: an `sql:"…"` condition can sit beside ordinary ones (`open & do > today & sql:"length(title) > 40"`, checked in the running app on 2026-09-30). The relative dates stay relative, the Builder shows the other conditions as usual and the SQL part as one "custom SQL" condition, and drop rules are still inferred from the rest.

## Decision

1. **The SQL tab goes.** The editor has Builder and Text.
2. **The Text tab has a "Show SQL" link** that reveals the filter compiled to SQL, read-only, noting that dates are filled in as of today. It's for learning the columns and debugging a view, and can be copied from.
3. **A raw `sql` fragment may use the named relative dates as `:today`, `:tomorrow`, `:yesterday`, `:start_of_week`, `:end_of_week`, `:start_of_month` and `:end_of_month`.** Each is replaced by a bound parameter holding that date (`YYYY-MM-DD`), resolved every time the filter runs, like the text language's `today` ([FILT-09]). Any other parameter (`?`, `@x`, `$x`, an unknown `:name`) is still rejected. This covers date arithmetic the language can't express, e.g. `sql:"do_date <= date(:today, '+3 days')"`.
4. **Help → Filter syntax gets a section on `sql:"…"`**: when to use it, the columns it can name, the date names, and what's refused.

## Consequences

- Views whose whole filter is already a raw fragment keep working; Text shows them as `sql:"…"`.
- The editor loses one tab and the "Edit as SQL" path; `/` still opens the Text tab.
- The design mock `paper-view-editor` shows three tabs; recorded as a deviation.

## Revisit if

Someone needs to write most of a filter in SQL often enough that a larger SQL editor pays for itself.
