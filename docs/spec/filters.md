---
areas: [FILT, INV]
phase: 1
---

# Filter language

Filters are stored as a JSON AST, compiled to SQL and evaluated by SQLite (ADR 006). All of this lives in `packages/filter`, which depends on nothing else in the repo.

## AST

```ts
type Filter =
  | { all: Filter[] } | { any: Filter[] } | { not: Filter }
  | { field: FieldRef; op: Op; value?: Value }
  | { under: TaskId; includeSelf?: boolean }        // descendants of a task
  | { sql: string };                                // read-only WHERE fragment over tasks_v (escape hatch)
type FieldRef = string;                              // built-in name or property key
type Op = 'eq'|'neq'|'lt'|'lte'|'gt'|'gte'|'in'|'nin'|'contains'|'has_any'|'has_all'|'has_none'|'is_empty'|'not_empty'|'within';
type Value = literal | { rel: RelDate } | { rel: RelRange } | { rel: RelNow };
type RelDate  = 'today'|'tomorrow'|'yesterday'|'start_of_week'|'end_of_week'|'start_of_month'|'end_of_month'|'start_of_year'|'end_of_year'
             | { offsetDays: number } | { offset: number; unit: 'w'|'m'|'y' }               // today+3d; today+2w, today+1m, today+1y
             | { weekday: 1|2|3|4|5|6|7; which: 'coming'|'next_week'|'last' };            // fri, next fri, last fri (1 = Monday)
type RelRange = 'this_week'|'next_week'|'last_week'|'this_month'|'next_month'|'last_month'|'this_year'|'next_year'|'last_year'
             | { nextDays: number }|{ pastDays: number }|{ next: number; unit: 'w'|'m'|'y' }|{ past: number; unit: 'w'|'m'|'y' }
             | { from: RangeEnd; to: RangeEnd }                                             // 2026-10-01..2026-10-31, today..fri
             | { nextHours: number }|{ pastHours: number };
type RangeEnd = string | RelDate;                                                            // a date (YYYY-MM-DD) or a relative date
type RelNow   = 'now' | { nowMinutes: number };      // now, now+3h (180), now-30m (-30)
```

- **[FILT-01]** A `FieldRef` resolves to a built-in task field or to a non-deleted property key. An unknown field is a validation error.
- **[FILT-02]** Week-relative values (`start of week`, `end of week`, `this week`, `next week`, `last week`) use the week-start setting, default Monday.
- **[FILT-03]** Select-property comparisons (`lt`, `lte`, `gt`, `gte`) use option order, so `priority >= P2` matches P1 and P2 when options are ordered highest first.
- **[FILT-16]** Empty values: `eq`, `lt`, `lte`, `gt`, `gte`, `in`, `within`, `contains`, `has_any` and `has_all` never match a task whose field is empty; `neq`, `nin` and `has_none` do match it; `is_empty` / `not_empty` test emptiness directly. A multi-value field (tags, `multi_select`) is empty when it has no values. A yes/no field is never empty: not set reads as no ([DATA-31], ADR 071).
- **[FILT-17]** Each operator is only valid for compatible field types (for example `within` for dates, `has_any` for tags and `multi_select`, ordering operators for numbers, durations, dates and selects; `is_empty`/`not_empty` (`no …`, `has …`) are not valid on a yes/no field: 'A yes/no is never empty: use "!urgent".'). An incompatible combination is a validation error.

## Text syntax

The filter text syntax is a small language of its own, close to Todoist's in look (`&`, `|`, `!`, `#tag`) but not in its words (another app's words get a hint, [FILT-30]), parsed with Peggy. The grammar and its examples are generated into `docs/generated/filter-grammar.md`.

```text
do <= today & open
do in this week & open & (#work | #vps | priority >= P2)
under:"Todo app" & !done
due <= fri & completed in last month
deadline within next 7d
due < now & open
due within next 3h
estimate < 60m & energy = high
no do & no parent            # undated top-level tasks
open & inbox & no do         # the Inbox
```

### Executable examples

Each `filter-example` block is a filter followed by `→` and the ids of the tasks it matches in the fixture dataset (`seedFixture`, `packages/core/src/seed/`, today Sun 27 Sep 2026; the test is `tests/integration/docs-examples.test.ts`). A test runs every block, so these examples can't go stale.

```filter-example
do <= today & open
→ car-insurance, electrician, evolu-spike, force-quit, headless, invoice, ios-test, property-tax, raw-sql, relay, storage-pressure
```

```filter-example
do in this week & open & (#work | #vps | priority >= P2)
→ car-insurance, evolu-spike, headless, invoice, raw-sql, relay
```

```filter-example
under:"Todo app" & !done
→ evolu-spike, force-quit, headless, ios-test, raw-sql, relay, storage-pressure
```

```filter-example
deadline within next 7d     # subtasks inherit Evolu spike's deadline (ADR 020)
→ car-insurance, evolu-spike, force-quit, headless, ios-test, raw-sql, relay, storage-pressure, vue-wrapper
```

```filter-example
estimate < 60m & energy = high
→ electrician
```

```filter-example
no do & no parent            # undated top-level tasks
→ finances, home, learn-rust, photo-library, printer-paper, standing-desk, todo-app
```

```filter-example
context has_any [Laptop] & !done
→ invoice, raw-sql, receipts
```

- **[FILT-04]** Every example above parses without error.
- **[FILT-05]** `format(parse(text))` is canonical: formatting a parsed text and parsing it again yields the same canonical text. Covered by a property test.
- **[FILT-06]** `parse(format(ast))` equals `ast` for every valid AST. Covered by a property test.
- **[FILT-07]** Parse errors report a position and a message suitable for showing in the view editor; a check of the whole filter once it reads (an operator a field doesn't take, a span past ten years) reports at the filter's start, as it has no single place.
- **[FILT-28]** What would silently match nothing, or something other than what was typed, is refused with what to write instead (the filter review of 2026-11-22; item 1y (c)): `#work*` ('"*" isn't a wildcard in #work*: for tags that start with work, use sql: (Help → Filter syntax); for the tag “work*” itself, write tags contains "work*".'; the first half only for a word ending in `*`), written back as `tags contains work*` for such a tag; text in single quotes, `title = 'Call'` ("Text goes in double quotes: "Call"."), a word that begins with `'` written back quoted; a `#` and a space where a condition must follow (after `&`, `|`, `(` or `!`), as in `open & # calls` ("A tag is written without a space after #: #calls. A # and a space start a comment."), on the operator's own line; a comment anywhere else, a line of its own between conditions included, still a comment; `under:'Home'` as a value in single quotes; and, in a raw `sql` fragment, a column without its table in the WHERE of a subquery over `tasks_v`, which SQLite reads as the subquery's own task (`EXISTS (SELECT 1 FROM tasks_v c WHERE c.parent_id = id)` compares c with itself): "In a subquery over tasks_v, name “id” by its table: c.id for the subquery's task, tasks_v.id for the task being tested."; and in the WHERE or HAVING of such a subquery whose tasks_v has no name of its own, any column, `tasks_v.id` being then its own: "In a subquery over tasks_v, give its tasks_v a name, as in FROM tasks_v c, then name “id” by its table: c.id for the subquery's task, tasks_v.id for the task being tested.". In the quick filter, words that alone name a date search titles, and its note says how to filter by the date ([UI-59]). (phase 7)
- **[FILT-29]** One case rule (ADR 227): the language's own words read in any case: keywords (`open`, `done`, `no`, `has`, `in`, `not in`, `within`, `contains`, `has_any`, `has_all`, `has_none`, `under:`, `under_or_self:`, `sql:`, `id:`), calendar words and day names ([FILT-26]) with their units (`today+2W`), `now`, yes/no, and field names and property keys (`Priority` names `priority`; keys are lowercase, [DATA-26]); the app writes them back lowercase. Options and statuses match in any case ([PROP-20]); a typed tag is lowercased ([DATA-08]); a one-word relative date (`Today`, `Now`, `fri`) is the word typed for a field whose values are words (an option, a tag, text). Durations' units too: `60M`, `1H30M`. On a text field (title, notes, a text or URL property), `=`, `!=`, `in`, `not in` and `contains` ignore case, folding A to Z only: "Über" and "über" differ (Unicode later, ADR 227 decision 4). Inside `sql:"…"`, SQLite's own rules.
- **[FILT-30]** A filter that doesn't read says what to write instead when it holds another app's words, outside quotes (the filter review's item 1y (e); D182): Todoist's `p1`–`p4` where a condition goes ("p1 is Todoist's: compare your priority property, such as priority = P1."), `no date` ("For tasks with no date, write no do & no due & no deadline."), `@home` ("Tags are written with #: #home."), `overdue` ("For overdue tasks, write open & (due < today | deadline < today)."), `not done` ("Write !done for not done."), `and` and `or` ("Write & for and, | for or."), a list in round brackets ("A list goes in square brackets: priority in [P1, P2]."), and `today` or `tomorrow` alone ("For today's tasks, write do <= today (or due, deadline)."), each only where the error is: the unknown name itself (`p1`, `date` after `no`, `overdue`, `today`), or the text at the parser's error (`@home`, `and`, `(` after `in`, `done` after `not`), never a part that reads, at the error's position ([FILT-07]). An unknown field names the one field or key at most two typos away: "Unknown field "priorty". Did you mean priority?"; none when two are as near.

## SQL compilation

- **[FILT-08]** A filter compiles to a parameterized WHERE clause over `tasks_v`. User values are always bound parameters, never spliced into SQL.
- **[FILT-09]** Relative dates and ranges are resolved to bound parameters at query time, in the clock's zone: the device's own, or the home time zone for a replica with no device of its own ([DATA-42], phase 8). `now` is the clock's instant truncated to the minute, wherever it is read (ADR 200 decision 11).
- **[FILT-10]** `under` matches the tasks whose ancestors include the task: it compiles to a test of `tasks_v.ancestor_ids`, the one projection of the tree (R-09). With `includeSelf: true` the task itself also matches. A task in a parent cycle that sync made and `maintenance()` hasn't repaired yet ([TREE-09]) has no ancestors, so it is under nothing until then, in SQL and in the reference evaluator alike ([FILT-13]).
- **[FILT-11]** A raw `sql` node is validated read-only: a single expression, no `;`, no DDL or DML keywords, no parameters other than the date names of [FILT-19]. Invalid fragments are rejected with an error shown in the editor.
- **[FILT-18]** A raw `sql` fragment is accepted only when the app can tell that SQLite will run it over every task without an error, because a query that fails, while it is read or while it runs, stops the database from saving anything more (ADR 014, ADR 094). It may name `tasks_v` columns (the built-in columns, from the one catalogue the property-key rule [DATA-26] also uses; property keys and their `__own`, `__from` and `__rank` columns), call SQLite's functions with the arguments each takes, and use SQL's expression syntax. Refused, with a message that says what to write instead: an unknown column or function, or one used where it doesn't exist (`value` outside a `json_each`); `WITH`; a function that can fail while the query runs (`abs`, `sum`, `json`, the JSON-changing functions, `likelihood`); a JSON function over a column that may not hold JSON (only `tags`, `ancestor_ids` and multi-select properties do) or with a path not written as text; a `LIKE` or `GLOB` pattern, or an `ESCAPE`, not written as text; an aggregate (`count`, `total`, …) outside a `(SELECT …)` or over the outer task alone; a `(SELECT …)` with more than one table after `FROM` (`tasks_v`, `json_each(…)` or `json_tree(…)`), with other than one column where a value is needed, with a column number after `GROUP BY` or `ORDER BY` (any number there, however written: `(0)`, `-(1)`, `3 COLLATE NOCASE`; or what SQLite turns into one while it reads the query: an `AND` with a number or an empty `IN ()` in it, `title IN () AND title`), or with a `LIMIT` or `OFFSET` that isn't a whole number; and any syntax SQLite has that the app doesn't read (numbers like `1e5`, `IS DISTINCT FROM`, row values, window functions). A stored view whose fragment is refused (from another device or an import) needs repair ([PROP-18]) and is never run.
- **[FILT-19]** A raw `sql` fragment may use the named relative dates `:today`, `:tomorrow`, `:yesterday`, `:start_of_week`, `:end_of_week`, `:start_of_month`, `:end_of_month`, `:start_of_year` and `:end_of_year` (outside quotes). Each becomes a bound parameter holding that `YYYY-MM-DD` date, resolved when the filter runs, like [FILT-09]; any other parameter is rejected ([FILT-11]). (ADR 034) (phase 3) `:now` is the instant `now` ([FILT-22]) in the stored instants' form (`2026-11-09T16:00:00.000Z`, [DATA-50]), so `due_at < :now` compares instants. (phase 6)
- **[FILT-22]** `now` in a filter (ADR 200 decision 11): `now`, `now+3h`, `now-30m` (a whole number of hours or minutes either way; the app writes hours when they are whole, `now+90m` otherwise) compared with a date or timestamp field by `=`, `!=`, `<`, `<=`, `>`, `>=`, moved at most ten years either way (D121); and the spans `next 3h` and `past 3h` with `within`: `due within next 3h` is from now up to, not including, now plus 3 hours; `past 3h` from now minus 3 hours up to, not including, now (so the two never share a minute); a span of hours is 1 hour to ten years (`next 0h` is refused, though `next 0d`, today alone, is taken; D121). A fixed time (a due date or deadline with a time) compares by its instant: `due < now` holds from the minute after its time, as it turns red ([UI-99]); `due = now` holds during that minute. A floating do time compares its date and time with the clock's date and time of day, as text, with no instant worked out ([DATA-45]): `do < now` is (`do_date`, `do_time`) before (today, HH:MM). A timestamp (`created`, `completed`) compares by its instant. An instant compares by its minute, as `now` does: `completed < now` doesn't take what was completed this minute, `completed = now` does. Against a day (`today`, a date) a timed field compares its day, as before ([DATA-48]). A filter naming `now` is queried again each minute while its list or count is shown ([UI-100]). (phase 6)
- **[FILT-25]** A span of days from today (ADR 222): `next Nd` is every day from today to the day `today+Nd` names, both included; `past Nd` from the day `today-Nd` names to today. So `due within next 7d` means `due >= today & due <= today+7d` (eight days, today the first), `next 0d` and `past 0d` are today alone, and no N is refused for being 0. (phase 7)
- **[FILT-26]** Calendar words (ADR 221), each a whole day or a span of whole days in the clock's zone, written with spaces; the forms with underscores written before (`this_week`, `start_of_month`) still read and are written back with spaces. **Periods**, with `in` or `within`: `this`, `next` or `last` with `week`, `month` or `year` (`completed in last month`); a week starts on Settings' week start ([FILT-02]); `last week` is the whole week before this one, not the past 7 days (`past 7d` says that). **Edges**, dates: `start of` and `end of` with `week`, `month` or `year`. **A day's name**, a date: `mon` … `sun` or the whole name, in any case, is the coming such day, on or after today (on a Friday, `fri` is today); `next fri` that day in next week, by the week start, as `next week` begins there (on a Saturday, `fri` and `next fri` are the same day; the owner, 2026-11-23); `last fri` the most recent one before today; the do-date picker reads `next fri` and `last fri` the same way ([CMD-21]); for a field that isn't a date, a day's name alone is the word typed (an option named Mon). **Units**: `w`, `m` and `y` beside `d`: `today+2w` is 14 days on, `today+1m` the same day next month or that month's last day when it has none (31 Jan + 1m is 28 or 29 Feb), `today+1y` the same for 12 months; `next 2w` is today through `today+2w`, `past 1m` the day `today-1m` names through today ([FILT-25]'s counting). **Ranges**: `A..B`, every day from A to B, both included, each end a date or a relative date (`2026-10-01..2026-10-31`, `today..fri`, `start of month..today`), with `in` or `within` (written `in`) and against a comparison ([FILT-27]); written as two dates, one that ends before it starts is refused ("A range ends on or after it starts."); with a relative end, one that falls before its start that day matches nothing. A date or a span reaches at most ten years from today ("A date can be moved by at most ten years."). (phase 7) `in` and `within` mean the same before a period, a span or a range (the filter review's item 1y (g)).
- **[FILT-27]** A span against a comparison (ADR 221 decision 5) is the days it covers, for every span of days (a period, `next 7d`, `next 2w`, a range): `due < this week` is before its first day, `<=` on or before its last, `>` after its last, `>=` on or after its first, `=` within it (as `in`), `!=` outside it, an empty date matching only `!=` ([FILT-16]). So `due <= this week` is "due by the end of this week". A span of hours from now compares the same way by its instants: `due < next 3h` is before now, `due <= next 3h` before now plus 3 hours, `due > next 3h` from now plus 3 hours on, `due >= next 3h` from now on ([FILT-22]). (phase 7)
- **[FILT-23]** An untimed date against `now` is its whole day, from its start to the next day's start in the clock's zone: `D < now` when its day has ended, `D <= now` when it has begun, `D > now` when it hasn't begun, `D >= now` when it hasn't ended, `D = now` while it lasts, `!=` the opposite (so due today, untimed, is `<= now` and `>= now` all day, and `< now` from tomorrow). An untimed date is within `next 3h` or `past 3h` when its day overlaps the span: due today, untimed, is within `next 3h` at 23:00, and due tomorrow is not within `next 3h` at 21:00. A floating do time is compared with a span's two ends as dates and times of day, each end worked out in the clock's zone; a span is never shorter on the clock than its hours, its end away from now moved out (D120): at a fall-back, when the clock goes back an hour, `next 1h` at 01:30 takes do times from 01:30 to 02:30, though the hour's real end reads 01:30 again. These are the same in SQL and in the reference evaluator ([FILT-13]). (phase 6)
- **[FILT-31]** `kind` is a built-in field ([DATA-69], ADR 260) whose values are the words `task` and `reminder`, compared with `=`, `!=`, `in` and `not in` as `status` is (`kind = reminder`, `kind != reminder`, `kind in [task, reminder]`), in any case, written back lowercase as typed; another value is refused, "kind needs task or reminder." It has no bare word and no `kind:` form (the language has no `field:value` form). A task with no stored kind, or one this version can't read, matches `kind = task`. A filter that doesn't name the kind matches both. A view's rules may set it, as they set the status: a task added in a view filtered by `kind = reminder` is a reminder ([CMD-10], [DROP-05]); a rule's only action on it is *set*. The Builder offers it ([UI-21]); a view may be sorted by it. (phase 8)
- **[FILT-24]** `repeats` is a read-only yes/no field (ADR 204 decision 15): yes when the task has a repeat, one that reads or one that can't be read ([DATA-51]); no for a done occurrence, which keeps none ([DATA-57]). `repeats` and `!repeats` filter by it, as any yes/no ([FILT-16]), in the filter's text and the view editor's Builder alike. No rule, drop or quick entry sets it: a condition on it can't be inverted ([INV-22]), so a view filtered by it accepts no drops, and a task added there goes to the Inbox ([DROP-01]); a repeat is set by *Repeat…* ([CMD-58]). Where the app sets a yes/no (the detail pane's rows, the pane for several, quick entry's bare words, a view's drop rules, `task.setFlag`) only Inbox and Someday are offered. (phase 6)
- **[FILT-20]** A duration in a filter is written `45m`, `2h`, `1h30m`, `1h 30m`, `1h30`, or a bare number of minutes; words (`1 hour`), `min`/`hr`, decimals and days are not accepted ("estimate needs a duration such as 45m or 1h 30m"). The app writes durations as `45m`, `2h`, `1h 30m`, the same as everywhere else ([UI-13], ADR 071). (phase 3)
- **[FILT-21]** A yes/no field reads like `inbox`: a bare `urgent` means "urgent is yes" and `!urgent` "not yes"; `urgent = yes`, `= no`, `= true` and `= false` (any case) parse too. The app writes `urgent` for yes and `urgent = no` for no (ADR 071). (phase 3)
- **[FILT-12]** Raw `sql` fragments run on a read-only connection where the platform allows it. (manual: on each platform, confirm the adapter opens a read-only connection or document why it can't. Checked 2026-10-17: it can't on any platform today. Evolu's database worker reads and writes through one SQLite connection (`@evolu/common`'s `Sqlite.js` opens one driver per database), and the stand-in is one in-memory database; a fragment is read-only because [FILT-11]'s and [FILT-18]'s checks refuse anything else before it runs (R-89).)
- **[FILT-13]** Compiling a filter and executing it against the fixture DB returns the same tasks as a reference evaluator over the same data. Covered by a property test.

## Hierarchy display

`hierarchy_mode` on a view controls how matches are shown.

- **[FILT-14]** `context` (default): matching tasks appear under their ancestors. Ancestors that don't match are shown dimmed and are not counted. In a view grouped by a date field, this applies within each group: a parent appears, dimmed, in every group that holds matching subtasks of it, and as a normal row in the group it matches itself, if any.
- **[FILT-15]** `flat`: only matches are shown, with no parent rows or parent names. A task that has a parent shows a small "↳" before its title; its tooltip, and what screen readers announce, is "Subtask of <parent's title>". The detail pane still shows the full path. Grouping never changes a view's hierarchy mode.

## Inversion

`invert(filter, task, now) → Change[] | Uninvertible(reason)` computes the minimal change that makes `task` match `filter`. It drives drop and add rules ([views.md](views.md)).

- **[INV-01]** If `task` already matches `filter`, `invert` returns an empty change list.
- **[INV-18]** Inside `all`, a child the task already satisfies contributes no change. For example `under:"Todo app" & !done` inverts for an open task by reparenting only.
- **[INV-19]** An inclusive bound on a date field (`lte` / `gte`) inverts to setting the field to the bound, so Today (`do <= today`) sets do → today. Exclusive bounds (`lt` / `gt`) and ordering comparisons on number, duration and select fields are uninvertible.
- **[INV-20]** `in` with exactly one value inverts like `eq`; with several values it is uninvertible. `neq`, `nin` and `not_empty` are uninvertible.
- **[INV-21]** `not` is pushed inward (`not all` → `any` of `not`s, `not any` → `all` of `not`s, `not not X` → `X`). On tags and `multi_select`, `not contains v` and `has_none` remove the values; `has_all` adds the missing ones. Any other negated condition is uninvertible.
- **[INV-22]** Only these fields can be changed by inversion: `status`, `do_date`, `do_time`, `due_date`, `deadline`, `inbox`, `someday`, the parent (through `under` or `parent` `is_empty`), tags and custom properties. Conditions on `title`, `notes`, timestamps, `created_by`/`updated_by` and `repeats` ([FILT-24]) are uninvertible unless already satisfied.
- **[INV-23]** `under X` is uninvertible when X is the task itself or one of its descendants.
- **[INV-24]** The merged changes of an `all` are checked with the reference evaluator; if the changed task still doesn't match, the filter is uninvertible.
- **[INV-25]** A yes/no field (`inbox`, `someday`, or a custom one such as `urgent`) inverts to setting the task's own value to yes, and its `!` form to setting it to no, which overrides an inherited yes (ADR 071). (phase 3)
- **[INV-26]** On any inherited field, a change sets or clears the task's *own* value; `clear` makes it inherit again. The check after merging ([INV-24]) sees what the task would inherit: a field the changes leave it without a value of its own (cleared, or a list emptied, [DATA-40]) shows what its parent passes down, nothing at the top level (ADR 158). A change of parent comes first, as in the write: after it, each inherited field the task doesn't hold itself reads as what the new parent passes down, and a yes/no field reads so even when it holds one, since the move clears it ([TREE-15]), unless a later change sets it; at the top level a yes/no field keeps its effective value, as its own. The inverter plans the rest on the task as moved, so it sets a yes/no value only where the new branch gives the wrong one (ADR 158). (phase 3)

Every row below is a spec rule. "Today" is Sun 2026-09-27 and the week starts Monday unless stated.

| ID | Filter | Task / context | Result |
|---|---|---|---|
| **[INV-02]** | `{all:[A,B]}` | A and B invert to changes on different fields | merged changes of A and B |
| **[INV-03]** | `{all:[A,B]}` | A and B invert to conflicting values for the same field | Uninvertible (conflict) |
| **[INV-04]** | `{field:"status",op:"eq",value:"open"}` | status `done` | status → `open` |
| **[INV-05]** | `{field:"tags",op:"has_any",value:["work"]}` | no tags | tags += `work` |
| **[INV-06]** | `{field:"tags",op:"has_any",value:["work","vps"]}` | neither tag | Uninvertible (several choices) |
| **[INV-07]** | `{field:"tags",op:"contains",value:"work"}` | no tags | tags += `work` |
| **[INV-08]** | `{not:{field:"tags",op:"has_any",value:["someday"]}}` | tags `[someday]` | tags −= `someday` |
| **[INV-09]** | `{field:"do_date",op:"within",value:{rel:"this_week"}}` | no do date; today Sun 2026-09-27 (in range) | do → 2026-09-27 |
| **[INV-10]** | `{field:"do_date",op:"within",value:{rel:"next_week"}}` | no do date; today not in range | do → 2026-09-28 (start of range) |
| **[INV-11]** | `{under:"T1"}` | task not under T1 | parent → T1, appended as last child |
| **[INV-12]** | `{field:"do_date",op:"is_empty"}` | do date 2026-09-30 | do → cleared |
| **[INV-13]** | `{any:[A,B]}` | exactly one branch already satisfied | changes from that branch (empty, since it is satisfied) |
| **[INV-14]** | `{any:[A,B]}` | no branch satisfied, no explicit rule on the view | Uninvertible (ambiguous `any`) |
| **[INV-15]** | `{field:"deadline",op:"within",value:{rel:{nextDays:7}}}` | no deadline | Uninvertible (range without a natural point) |
| **[INV-16]** | `{field:"created_by",op:"eq",value:"agent:Hermes"}` | created_by `mac-studio` | Uninvertible (field can't be set) |
| **[INV-17]** | `{sql:"estimate < 60"}` | any | Uninvertible (raw SQL) |
| **[INV-29]** | `{field:"do_date",op:"lte",value:{rel:"this_week"}}`; `op:"eq"` with `{rel:{from:"2026-10-05",to:"2026-10-09"}}` | no do date | do → 2026-09-27 (the span's last day, as [INV-19]'s bound); `=` a period or a range as `in` it ([INV-09], [INV-10], [INV-28]): do → 2026-10-05 |
| **[INV-28]** | `{field:"do_date",op:"within",value:{rel:"last_month"}}` | no do date | Uninvertible (the period is over: no date in it is ahead; ADR 221) |
| **[INV-27]** | `{field:"due_date",op:"lt",value:{rel:"now"}}`, or any condition naming `now` or `next 3h`/`past 3h` | a task that doesn't meet it | Uninvertible (`now` moves: no value would stay matching); met already, it changes nothing ([INV-18]) (phase 6) |

`any` with an explicit view rule is handled by the view's drop rules, not by `invert` ([views.md](views.md), DROP rules).
