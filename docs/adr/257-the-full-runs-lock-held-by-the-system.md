# 257. The full run's lock is held by the system too, through one lock owner

- Status: proposed
- Date: 2026-12-17
- Amends: ADR 065 (the tiers' lock: how it is held, judged and taken over); ADR 256 (its lock moves to a shared owner, unchanged).

## Context

ADR 256 made the agent's locks the system's: an exclusive SQLite transaction left open on a file, ended with its process however it ends. Its sweep found the same pattern in the tooling: the full run's lock (`scripts/test-impact/tier-lock.ts`, ADR 065) is a file naming a process, its commit and its start, judged stale when that process is gone or the lock is over an hour old, and then removed and taken over. It guards test timing, not data (two runs overlapping make timing tests flaky), but it carries the same faults: process ids reused, a stale file set aside by path while another may be taking it, and an hour's guess at how long a run lasts. The owner chose to move it to the system's lock too (2026-12-17, in conversation: "Move it to the system lock").

## Decision

1. **One owner of the lock**, `packages/storage/src/process-lock.ts` (exported as `@cinnabar/storage/process-lock`): `LockFile` (its path readable only there), `tryLock(lock, waitMs)` (the release, or null when another holds it) and `isHeld(lock)` (asked without waiting, never creating the file), built as ADR 256 decides. Storage owns it because it is SQLite on a file and both the agent and the scripts already import storage. `apps/agent/src/lock.ts` keeps only the agent's words and its one-second wait, over it.
2. **The full run holds `full-run.lock.sqlite`** in the test-impact folder every checkout shares, for its whole life, and lets go only by ending. Taking it waits while another run holds it, saying once what it waits for, polling every 5 s as today.
3. **What the run is, for the words only:** the holder writes `full-run.json` (its process id, commit and start) once it holds the lock; a waiter reads it only while the lock is held, to say what it waits for and to let a run's own steps through (`CINNABAR_FULL_RUN_PID`, ADR 085). It never decides whether the lock is held. One being written while read is said as "a full run" without its details.
4. **Gone:** the stale and unreadable states, `STALE_MS`, `UNREADABLE_MS`, the takeover, `releaseIfMine` and its `exit` handler. A run killed holds nothing.
5. **The move:** the old `full-run.lock` is no longer read. A full run of a commit from before this change is still started by this checkout's `verify:commit`, so it takes the new lock; only a run started by an old checkout's own code would go unseen, and none is.

## Consequences

- One lock implementation in the repo, tested once (its owner's tests move from the agent's with it); the agent's and the tiers' tests keep what is theirs (the words, the waiting, the exemption).
- The agent's hook (ADR 114) asks `runningFullRun()` as before; it reads `isHeld` and the run's file.
