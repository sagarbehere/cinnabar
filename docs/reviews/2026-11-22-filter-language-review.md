# Filter language review, 2026-11-22

Independent review against Todoist, Things 3, OmniFocus, TickTick, Taskwarrior, Jira JQL, Linear, Notion, Obsidian Tasks and Dataview. About 290 filter texts went through the real `parseFilter`; each one that parsed was run through `queryTasks` on the fixture (today 2026-09-27) plus added tasks. The raw cases and results are in this folder (`cases*.json`, `results*.txt`, `harness.mts`).

Verdict: the base is strong. Every property type has sensible operators, empty checks, and/or/not with brackets, `now`-relative times, completed/created/updated, `repeats`, subtree filters, and SQL for everything else. The gaps a switcher will hit are listed below.

## Ranked gaps

1. **Calendar periods**: last week, next month, this year, weekday names (`due <= friday`), week and month units (`today+2w`, `next 1w`), range literals (`2026-10-01..2026-10-31`). All are parse errors today. Workarounds are rolling windows (`past 7d`) or SQL.
2. **`next 7d` covers 8 days** (today through today+7; `past 7d` likewise). Todoist's "next 7 days" covers 7. Neither the spec nor Help says which. Decide before views are saved after launch.
3. **Text search**:
   - No single "title or notes" field.
   - The quick filter matches one phrase, titles only.
   - No starts-with outside SQL, and no regex, even in SQL.
   - Case folding is ASCII only: "über" misses "Über".
   - Text `=` and `in` are case-sensitive, while `contains` isn't.
4. **Tags**: `#work*` silently matches nothing (`*` is a legal tag character), and `#work` doesn't match `work/client-a`. SQL is the only way.
5. **First contact for Todoist and Jira users**:
   - These all fail: `today | overdue`, `no date`, `p1`, `@home`, `not done`, `#a and #b`, `priority in (P1, P2)`.
   - Keywords are case-sensitive.
   - The errors are raw parser lists.
   - The quick filter turns `today` into a title search.
6. **Grouping**: not by tag or multi-select ([VIEW-18] refuses it), dates by day only, and not by completed date.
7. **Parent and children**: no `parent:"X"` for direct children. "Parent has X" and "has a child due today" need SQL with traps: `json_each(p.tags)` is refused, and an unqualified `parent_id` silently matches nothing.
8. **Times**: `due_time` and `deadline_time` aren't fields (`do_time` works, but is documented nowhere).
9. **Lower priority**:
   - Comparing two fields (`due < deadline`) needs SQL.
   - There is no cancelled status (a data-model choice).
   - There is no reuse of a saved view and no limit.

## Spec, Help and code disagreements

1. [FILT-07]: `validateFilter` issues are all reported at line 1, column 1.
2. Help implies one-word titles need no quotes, but `under:Home` is refused.
3. Help says `contains` ignores case, but only for ASCII. The spec says nothing about case.
4. How many days `next Nd` covers is stated nowhere.
5. Help leaves out `updated` and `do_time`. `child_count`, `depth` and `open_child_count` appear in Help only inside SQL.
6. Help says `in` goes with periods and `within` with spans, but either word works for both.
7. The spec calls the syntax "Todoist-flavoured", but no Todoist keyword parses.
8. Status values are written back inconsistently: `status != done` becomes `status != "done"`.

## Ergonomics

- **Silent traps:**
  - `#work*` matches nothing.
  - Single-quoted text matches nothing.
  - `# calls`, with a space, starts a comment.
  - An unqualified `parent_id` in a SQL subquery matches nothing.
  - The quick filter takes keywords as title words.
- **Error messages:** the good ones are unknown options, duplicate titles and `has urgent`. The poor ones are the parser's raw lists, which appear for exactly the foreign syntax people type first, and typos (`todya`, `priorty`) get no "did you mean".
- **Case:** one rule is needed for keywords, options, tags and text.
- **Builder:** `parent`, `do_time`, `depth` and `open_child_count` aren't in it.
- **Inheritance:** `no due` leaves out the subtasks of a dated parent. That's correct for the model but will surprise Todoist and Things users. Asking for a task's own value needs SQL.
