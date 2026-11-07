# ADR 200 section E (Storage): review, 2026-11-07

A fresh reviewer (opus) checked section E (decisions 50–58, commit 529bb0a) against `packages/storage`, `packages/core` (`tasks-view.ts`, `tx.ts`, `query.ts`, `clock.ts`), `packages/filter` and `@evolu/common` 8.27.1. **No column name or type changes.** Twelve findings, all in the readers' SQL, the text, or missing touch points; all taken into section E the same day:

- **S-01** The instant's form check (a `GLOB` plus `julianday`) accepted impossible instants that JS refuses: now a `strftime` round trip, the hour below 24 (`strftime` returns `T24:00` unchanged, found while checking the fix), and whole seconds (`unixepoch`) for the fit.
- **S-02** A symmetric ±14 h fit missed an older build's one-day date move in zones at ±10 h or more: now −14 h … +12 h, the remaining gap stated, named in the deploy rule.
- **S-03** A range's end exactly at midnight took the next untimed day: `:dayLast` is the day of T1 − 1 ms.
- **S-04** The stated reason for no index was wrong (with all five arms indexed SQLite takes a MULTI-INDEX OR); the conclusion stands on the scan's 1 ms.
- **S-05** The integer evidence for the browser cited the wrong thing: now `@evolu/sqlite-wasm`'s binding; better-sqlite3 binds every number as a double (a trap for probes); an old Evolu's non-STRICT tables checked once in unit 1.
- **S-06** `repeats` as a flag field would get `__parent`/`__pfrom` columns: not settable, not inherited, the flags' parent columns derived from `inherit`; the other repeat columns in `OTHER_COLUMNS`.
- **S-07** The projection of an inherited time for a task in a parent cycle: given.
- **S-08** The instant's repair could write a partial group: it writes the whole group as read (decisions 6 and 52).
- **S-09** Date properties' readers disagreed between decisions 16 and 56 (`WHEN 'text'` chosen), `__at` lacked the zone check, the own instant had no name (`<key>__at__own`), `tasksViewColumns` lists both.
- **S-10** `due_time`/`due_zone` are own values: named `__own`; `repeat_of`, `repeat_date`, `copy_of` read tolerantly in `tasks_v`.
- **S-11** Touch points: `data-model-tables.test.ts`, `json-columns.test.ts`, architecture §4 rule 6, [DATA-01] in the Amends line.
- **S-12** The numbers are Node's; WebKit in the built app confirms them in units 2, 3 and 9.

Outside section E, also taken: the catalogue's `do_time` (settable, patched) is swept into the group writer in unit 1; decision 11's `last Nh` becomes `past Nh`, the existing `past Nd`'s word (for the owner to confirm).
