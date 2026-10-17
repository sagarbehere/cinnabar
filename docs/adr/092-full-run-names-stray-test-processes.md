# 092. The full run names test processes left running from before it started

- Status: **accepted (by owner, 2026-10-12, in conversation)**: the proposal in `docs/guidance-log.md` (2026-10-12, "the full run grew from 5.7 to 8.0 min"): `verify:commit` names, and doesn't kill, Vitest or Playwright processes from either checkout that are older than its own start, beside its timing; superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-12
- Amends: none (adds a line to `verify:commit`'s report, ADR 042)

## Context

In the ninth session the full run grew from 5.7 to 8.0 minutes with no SLOWER line. The cause was a Vitest worker in the main checkout left spinning at 100% CPU for over an hour and a half by a test run that had been stopped by its command line, not by its workers (guidance log, 2026-10-12). Nothing in the run's report hinted at it; it was found by measuring every test's time across runs. Since then the session start checks for strays by hand (`pgrep -fl "vitest/dist/workers|playwright"`), but a stray started during a session would still go unseen by the run it slows.

## Decision

1. **When the full run starts** (once it holds the full-run lock, ADR 065, and before its first step), `verify:commit` lists the processes running on the machine and keeps those that are test processes from either checkout and were already running: a command line naming `node_modules/vitest`, `node_modules/playwright` or `node_modules/@playwright` under the main checkout or the full run's own (`VERIFY_DIR`). The Claude app's own Playwright server isn't under either, so it isn't named. Its own steps start after it, so they are never named.
2. **It names them beside its timing**, on the line after "PASSED/FAILED in N min": how many, and for each its process id, what it is (a Vitest or Playwright process), which checkout, and how long it had been running when the run started. With none, it prints nothing.
3. **It never kills or waits for them**, and the run's result doesn't depend on them: a stray is a lead for reading a slow run, as WebKit's faults are (ADR 066), and stopping a process is the person's call.

## What makes each rule true

- *Which processes:* `strayTestProcesses(ps, checkouts)` in `scripts/test-impact/strays.ts` (a pure function over the text of `ps -axo pid=,etime=,command=`, the same columns on macOS and Linux), with `parseElapsed` for `ps`'s `[[dd-]hh:]mm:ss`. Tests: `scripts/test-impact/strays.test.ts`: a Vitest worker and a Playwright runner from each checkout are named; a process of another checkout, the Claude app's Playwright server, another program and `ps` itself are not; each elapsed-time form reads to its seconds.
- *When and where it is printed (older than the run):* `scripts/verify-commit.ts` takes the list once, right after the lock and before its first step, so everything in it started before the run, and prints `strayNote(...)` after the timing line. The entry point only wires (§2).
- *Never kills:* nothing in the module or the entry point sends a signal; the note is text.

## Sync impact

None: tooling only.

## Consequences

A run slowed by a leftover test process says so in its own report, with the process id to stop. One `ps` call per full run.

## Revisit if

A stray turns up that this misses (a test process run from elsewhere, or under another name): widen the match, with a test of that command line.
