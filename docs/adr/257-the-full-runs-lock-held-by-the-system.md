# 257. The full run's lock is held by the system too, through one lock owner

- Status: **accepted (by owner, 2026-12-17, in conversation: "Accept, build it")**; decisions 2 and 3 completed by its design check the same day (E1, E4–E6: the words for a run not yet named, the run id, the hang, the first wait)
- Date: 2026-12-17
- Amends: ADR 065 (the tiers' lock: how it is held, judged and taken over); ADR 085 (a run's steps exempt by its run id, not its process id); ADR 114 (the hook's refusal names the run by `runningFullRun`'s words); ADR 256 (its lock moves to a shared owner, unchanged).

## Context

ADR 256 made the agent's locks the system's: an exclusive SQLite transaction left open on a file, ended with its process however it ends. Its sweep found the same pattern in the tooling: the full run's lock (`scripts/test-impact/tier-lock.ts`, ADR 065) is a file naming a process, its commit and its start, judged stale when that process is gone or the lock is over an hour old, and then removed and taken over. It guards test timing, not data (two runs overlapping make timing tests flaky), but it carries the same faults: process ids reused, a stale file set aside by path while another may be taking it, and an hour's guess at how long a run lasts. The owner chose to move it to the system's lock too (2026-12-17, in conversation: "Move it to the system lock").

## Decision

1. **One owner of the lock**, `packages/storage/src/process-lock.ts` (exported as `@cinnabar/storage/process-lock`): `LockFile` (its path readable only there), `tryLock(lock, waitMs)` (the release, or null when another holds it) and `isHeld(lock)` (asked without waiting, never creating the file), built as ADR 256 decides. Storage owns it because it is SQLite on a file and both the agent and the scripts already import storage. `apps/agent/src/lock.ts` keeps only the agent's words and its one-second wait, over it.
2. **The full run holds `full-run.lock.sqlite`** in the test-impact folder every checkout shares (made first if missing), for its whole life, and lets go only by ending; `acquireFullRunLock` returns the release, for tests. Taking it waits a second (so another's brief check never sends it to sleep; review E6), then while another run holds it, saying once what it waits for, polling every 5 s as today.
3. **What the run is, for the words and the exemption only:** once it holds the lock, the run writes `full-run.json` (its process id, commit, start, and a random run id) and puts the run id in `CINNABAR_FULL_RUN`, which every step it starts inherits; a step whose variable matches the record's run id doesn't wait (ADR 085: a variable left from another run matches nothing, as a process id reused could; review E4). The record is read only while the lock is held, never to decide whether it is. A run whose record isn't written yet, or can't be read, is "a full run" whose commit and start are unknown, worded so (the guard hook's refusal included, which would otherwise throw and, failing closed, block every command; review E1), and exempts nothing. A run that hangs holds the lock until it is stopped: the waiting words name its process id (review E5).
4. **Gone:** the stale and unreadable states, `STALE_MS`, `UNREADABLE_MS`, the takeover, `releaseIfMine` and its `exit` handler. A run killed holds nothing.
5. **The move:** the old `full-run.lock` is no longer read. A full run of a commit from before this change is still started by this checkout's `verify:commit`, so it takes the new lock; only a run started by an old checkout's own code would go unseen, and none is.

## Consequences

- A checkout still on the old code (`full-run.lock`) doesn't see a run of the new, nor the reverse, until it is updated (review E8); on each machine that is the moment of a pull.
- One lock implementation in the repo, tested once (its owner's tests move from the agent's with it); the agent's and the tiers' tests keep what is theirs (the words, the waiting, the exemption).
- The agent's hook (ADR 114) asks `runningFullRun()` as before; it reads `isHeld` and the run's file.
