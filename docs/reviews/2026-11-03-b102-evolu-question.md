# B-102: a question for Evolu (draft, not posted: waits for the owner's yes)

Measured 2026-11-03 (the 78th session) with a probe that patched the built DbWorker in the test browser only (its copy in the session's scratch, not kept). To post on github.com/evoluhq/evolu once the owner agrees.

**Title:** A batch of row updates costs ~0.33 ms a row in the browser: half of it the per-change time row

Hi! A follow-up with numbers, as on #768. Our todo app updates every task selected in one batch (one `update` per row, one microtask). At 10,000 tasks, one batch changing **one column** takes **3.2 s** in Chromium (built app, `@evolu/common` 8.24.1, encrypted OPFS file of 86 MB, 327,000 history rows), against **0.33 s** in Node on a plain file. The main thread is idle throughout; it is all the DbWorker.

Timing each statement inside the worker for that batch (10,000 rows, one column each):

| statement | runs | time |
|---|---|---|
| `insert into evolu_history … on conflict do nothing` | 20,000 (the column + `updatedAt`) | 1,418 ms |
| `with firstChange … lastChange …` (the time row's recompute) | 10,000 | 876 ms |
| `commit` | 4 | 499 ms |
| `with existingTimestamp … insert … on conflict do update` | 10,000 | 343 ms |
| `evolu_skiplist_insert` | 10,000 | 100 ms |

So the time row each change stores (`applyColumnChange`'s `isTimeColumn` branch: a history insert and four seeks to recompute `createdAt`/`updatedAt`) is about half of a one-column update's cost; it's unchanged in 8.26.0. A V8 profile of the same batch puts 1.85 s of 3.8 s in the SAH pool's `read`/`write` (the 16 MB page cache misses on the history's indexes; every page encrypted and journalled).

Settings we tried by patching the worker (crash-safe ones only matter to us, the rest just to size the costs):

| setting | 1 column, 10,000 rows |
|---|---|
| as shipped (`journal_mode=delete`, `cache_size=-16384`) | 3.19 s |
| `cache_size=-131072` | 2.53 s (−20%) |
| `synchronous=off`, or `journal_mode=truncate` | no change |
| `journal_mode=memory` (not crash-safe; to size the journal's share) | 1.95 s |
| `locking_mode=exclusive; journal_mode=wal` | WAL not taken |

Questions:
1. Could the time row be cheaper for a local update of an existing row, e.g. `updatedAt = max(updatedAt, new)` without the four seeks, or one time row per batch/row only when it changes the result?
2. Could the page cache size be an option (or larger by default) for the web driver?
3. Is WAL (exclusive) possible on the SAH pool with the codec, to drop the journal's copy of each page?

Happy to run anything you'd like measured.
