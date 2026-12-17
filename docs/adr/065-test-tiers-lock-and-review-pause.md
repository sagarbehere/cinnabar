# 065. The test tiers never run at once on a machine; the periodic review waits for the last one's findings

- Status: accepted (by owner, 2026-10-10, in conversation: lock the tiers, `verify:fast` waits; no periodic review until the 2026-10-01 review's findings are done, and its reminder stays quiet meanwhile); amended by ADR 085 (`npm test`, `npm run typecheck` and `npm run arch:check` wait for the lock too); superseded by ADR 134 (the process is in `docs/process.md`) Decision 3 amended by ADR 170: the pause goes with the 7-day review a scoped review replaces. Amended by ADR 252: the full run also checks free memory before it starts.; amended by ADR 257 if accepted (the lock held by the system)
- Date: 2026-10-10
- Amends: ADR 042 (the two tiers on one machine); ADR 046 decision 5 (the periodic review every 7 days of active work)

## Context

- **The tiers' load.** On 2026-10-10 the full run of `1751a30` failed on a flaky WebKit test (the app didn't load within 5 s) and four tests ran 3–4× slower, because a `verify:fast` (all end-to-end tests) ran on the same machine at the same time. Run alone, it passed. The guidance log already said not to do that; nothing enforced it.
- **The review reminder.** ADR 046 asks for an architecture review every 7 days of active work, and `verify:commit` prints REVIEW DUE once 7 days have passed. The 2026-10-01 review's findings are being fixed in its order of work (38 of 50 still open on 2026-10-10); a new review now would mostly repeat them.

## Decision

1. **The full run holds a lock while it runs** (`full-run.lock` in the per-machine test-impact folder, shared by every checkout), naming its process, commit and start.
2. **`verify:fast` waits while a full run holds it**, saying once what it waits for, then runs. So does another full run. A lock whose process is gone (a crashed run) holds nothing.
3. **No periodic review while the last review has open findings.** A finding is open until its **Status:** line says "done". The reminder stays quiet meanwhile; once every finding is done, the 7-day rule applies again from the last review's date. A phase exit still needs a review (ADR 046), unchanged.

### What makes each rule true

- Rules 1–2: `scripts/test-impact/tier-lock.ts` (`acquireFullRunLock`, `waitForFullRun`, `holder`), called at the start of `scripts/verify-fast.ts` and before `verify:commit` checks out its commit. Taking the lock is atomic (the file is created only if absent), and a lock whose process is gone or that is over an hour old (a full run takes under 15 minutes) is taken over, so a crash, even one whose pid is reused, can't hold anything. A lock still being written is waited on, never taken over (unless it is still unreadable after 10 s: a run killed while writing it), and a stale one is removed only if the file is unchanged since it was judged; the window left (between that check and the removal) is microseconds, during a crash takeover on one person's machine. Unit tests for a running holder, a crashed one, an old one, a broken file, not waiting for itself, and taking, waiting for and taking over the lock.
- Rule 3: `openFindings()` and `reviewReminder(last, today, open)` in `scripts/arch/periodic.ts`, with tests; `verify:commit` passes the newest report's open count.

## Where this lives

The "Which tests a change can affect (the test tiers)" and "Architecture checks" rows of `docs/architecture.md` §1; `scripts/test-impact/tier-lock.ts`, `scripts/arch/periodic.ts`.

## Sync impact

None.

## Consequences

- A commit made while a full run is going waits for it (up to ~7 minutes on the Mac).
- Two full runs started close together run one after the other.
- The next periodic review comes after R-55's fix, or at Phase 4's exit, whichever is first.

## Revisit if

Waiting for the full run slows work more than the flaky results cost, or a review finding stays open for long with no plan (then the pause hides drift).
