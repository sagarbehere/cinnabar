# Guidance log

Every discovered issue asks: **how could the guidance have prevented this, or caught it sooner?** (ADR 046, decision 8.) An issue means any of these:
- a review finding (per commit or periodic);
- a bug the owner reports;
- a test failure that exposed a real defect;
- an escape;
- a guard rail that fired on correct code.

The answer is written here, newest first, as one entry:
- **Issue:** what happened, with a pointer (commit, finding, report).
- **Class:** the kind of mistake, named so it can be recognised next time.
- **Guidance change:** what was changed, and where (`docs/architecture.md`, `docs/reviews/commit-review.md`, a check in `scripts/arch/`, a test). Or a proposal to the owner, for CLAUDE.md rules, thresholds and banned patterns (ADR 046, decision 8). Or "none, because …" when no reasonable rule would have caught it.
- **Commit:** where the change landed.

Read this file when a session starts. The commit reviewer checks that a change fixing an issue has its entry.

---

## 2026-10-01: setting up ADR 046's guard rails

- **Issue:** the Claude Code hook that blocks skipping git hooks (`scripts/review/guard.mjs`) refused a harmless command whose quoted text contained `-n`.
  - **Class:** a guard that matches text without understanding where flags can be. It fired on correct input.
  - **Guidance change:** the guard ignores quoted text and heredocs, and has unit tests for the cases it must allow (`scripts/review/guard.test.ts`). Every new guard needs tests for what it must *let through*, not only for what it blocks; this is now an item in the commit-review checklist.
  - **Commit:** the ADR 046 tooling commit.
- **Issue:** the map named some owners loosely ("core `dates.ts`"), so the check that each signature's owner appears in `docs/architecture.md` failed.
  - **Class:** two descriptions of one fact (the map and the signature list) drifting apart.
  - **Guidance change:** the map names owner files by full path, and `scripts/arch/arch.test.ts` checks that the two agree.
  - **Commit:** the ADR 046 tooling commit.

## 2026-10-01: the architecture review (`docs/reviews/2026-10-01-architecture-review.md`)

Fifty structural findings in five weeks of agent-written code. The causes, and what changed for each:

- **Issue:** the same concept was implemented 5–10 times (field labels, value parsing, dates, order keys, plurals).
  - **Class:** no owner for a concept, so each session wrote its own helper next to its change.
  - **Guidance change:** `docs/architecture.md` §1 (one owner per concept) and §3 (one way per job); CLAUDE.md rule "find the owner first"; ownership signatures and jscpd in `arch:check`.
- **Issue:** domain logic in `store.ts` (1835 lines) and `ui/logic`.
  - **Class:** layer rules covered imports, not what code may do; the store was the easiest place to make anything work.
  - **Guidance change:** layer contracts (`docs/architecture.md` §2); the app may not call `storage.query`/`mutate` (`.dependency-cruiser.cjs`, ESLint); size limits with a ratchet.
- **Issue:** six ways to queue writes, five to handle errors, six keyboard mechanisms.
  - **Class:** no canonical pattern was named, so each feature picked the nearest example.
  - **Guidance change:** `docs/architecture.md` §3; `no-floating-promises` and no empty `catch`; the commit-review checklist asks "is there already a way to do this job?".
- **Issue:** special cases keyed to literal values (`'priority'`, `'hermes'`, `'Undo'`), and flags patched on for single bugs.
  - **Class:** bugs fixed where they showed up, without asking where else.
  - **Guidance change:** CLAUDE.md rule "fix the class, not the case"; the "Fix a bug" recipe; this log.
- **Issue:** writes that break with a second device (seeding at start-up, JSON read-modify-write, value-based change detection, writer-only invariants).
  - **Class:** Phase 4's constraints weren't stated where Phase 3 code was written.
  - **Guidance change:** the write rules in `docs/architecture.md` §4, from now on, not only in Phase 4.
- **Issue:** these went unnoticed for about 150 commits.
  - **Class:** nobody reviewed the code; behaviour was reviewed, structure wasn't.
  - **Guidance change:** a fresh-context review of every commit, enforced by the `commit-msg` hook (ADR 046, decision 4); an architecture review every phase exit and every 7 days.
- **Issue:** the spec-before-code rule never applied to `apps/`, and was only a warning locally.
  - **Class:** a guard whose scope missed where the code moved to.
  - **Guidance change:** the strict `commit-msg` spec check covering `apps/` (Q21); the commit-review checklist asks whether each guard's scope still covers the change.

---

## Before 2026-10-01: bug patterns from daily use (moved from `docs/progress.md`)

Most bugs found during the daily-use fixes fell into these patterns. Check new work against them; the guards named here exist.

- **A. A refresh wipes what the user is in the middle of** (drafts, confirmations). Guard: [UI-53] tests in `tests/e2e/refresh.spec.ts`, using `syncedChange()` from `tests/e2e/support.ts`. Reset local UI state only when the *identity* changes, and never overwrite a field that has focus. Matters more once sync (Phase 4) makes refreshes arrive at any time.
- **B. Single-task assumptions in commands that accept several.** Guard: [CMD-25], [CMD-26] tests. Commands with `when: hasSelection` loop over the selection and handle a mixed one; single-task commands require `selection.length === 1` in `when`.
- **C. Several layers handling one key.** Guard: [CMD-28] tests in `tests/e2e/keys-in-fields.spec.ts`. A component that handles a key stops it; a blur caused by removing a field must not save when Esc meant "cancel".
- **D. Races between fast input and async work.** Queue input behind pending commands (found 2026-09-28: the entry row's Enter read its place before a queued Tab; a pending [UI-55] single-click wiped a quick ⇧-click range — a new click must settle what's pending first); run timing-sensitive tests with `npx playwright test <file> --repeat-each=10` before committing.
- **E. List order assumed to be tree or creation order.** Use the rows as drawn (`listRows`) for anything the user sees as "above" or "below".
- **F. Spec says it, nothing checks the UI does it.** When a rule describes something visible, its test looks at the UI.
- **G. Test data not made the way the app makes it.** Guard: "test data" test in `tests/integration/fixture.test.ts`.
- **H. Code that orders or compares differently from the database** (`localeCompare` on order keys drew a first-inserted task last). Compare stored keys with plain `<`. Guard: drawn order equals `ORDER BY order_key`.
- **I. One broken item stopping everything** (a view needing repair froze the list). Anything computed for all views, properties or tasks skips an item that fails. Guard: [PROP-18] test in `tests/e2e/broken-view.spec.ts`.
- **J. Detecting a change by a value that can repeat** (two "Set do date" in a row looked like no change). Use a counter or identity. Testing lesson: **do things twice**; guard: `tests/e2e/linger-repeat.spec.ts`.
- **Testing lessons from day 4:** after switching views, wait for the *new list* (e.g. a row that only it has, or a checked checkbox in the Logbook), not just the heading: the heading changes a moment before the list reloads. The view editor opens asynchronously (it loads sample tasks first), so wait for its field to have focus before pressing Esc. A synthetic `dblclick` fires both clicks before the list refreshes; to test "the second click lands on the row that slid up", click, wait for the row to go, then click the same spot.
- **K. A visual snapshot that can't see a change.** `toHaveScreenshot` ignores pixels whose colour differs less than its threshold, so pale tints and faint highlights can change without failing (found 2026-10-01: the row editor's new tints passed against the old baseline). Whenever a component changes, delete all of its story PNGs (and those of stories that contain it) and run `npm run visual` to record them again, then look at the new ones.
- **WebKit stalls under heavy CPU load** (clicks time out waiting for "stable"): E2E runs with 4 workers locally, and no local retries, so real races still show.
