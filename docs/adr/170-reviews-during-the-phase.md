# 170. Reviews during the phase: a scoped review every 6 units, findings handled by severity, a fix reviewed against its finding

- Status: accepted (by owner, 2026-10-22, in conversation: suggestions 2, 3 and 5 as the session put them, accepted as an ADR; 4 started at once); the details below the suggestions (the count of units, the report's form, keeping the follow-up pass) accepted (by owner's delegation, 2026-10-20), D30; amended 2026-11-15 (by owner, in conversation): a commit that fixes the last report's own findings doesn't count toward the next
- Date: 2026-10-22
- Amends: ADR 134 (the periodic review in `docs/process.md`: every 7 days once the last review's findings are done, ADR 046 decision 5 as ADR 065 amended it)

## Context

The two phase-exit reviews found 70 findings (2026-10-16) and 87 (2026-10-20), and each took 3 to 4 days of units to fix. The 87 were 8 structural, 30 debt and 49 minor; six of the eight structural ones were the next phase's own design work (the phone, R-204–R-210), and only two were defects in what the phase built (R-126, R-127). By category: 20 code that disagreed with the spec or an ADR, 16 accretion, 15 a concept implemented twice, 12 tests that don't follow their owners, 11 a second way for one job. 21 of the 87 name an earlier review's finding that was half fixed.

Meanwhile the per-commit review ran 554 passes for 348 units with a median of 0 findings to fix. It reads one unit's diff, so it can't see a concept drift across commits; the whole-repo review is the only one that does, and it ran once, at the end. ADR 046's "Revisit if" named this case: the per-commit review finds nothing for weeks while the periodic reviews keep finding structural problems. The 7-day periodic review didn't help: it waits while the last review has open findings (ADR 065), and the last review always had some, so it never ran between exits. Phase 5 would repeat that, since R-204–R-211 stay open until the phone is built.

The time went mostly into giving all 87 the same process: an ADR or spec edit, a unit, a review, fixes, a second pass, one finding or a small group at a time.

## Decision

1. **A scoped review every 6 units of product code** (suggestion 2). After the full run that comes about every 6 units, one fresh reviewer (the strongest model) runs `docs/reviews/prompt.md`'s *Scoped review*: the concepts the commits since the last review touched, each searched across the whole repo with the prompt's priorities (duplicates, layers, one way per job, accretion, spec and code agreement, tests). It writes `docs/reviews/YYYY-MM-DD-scoped-review.md` (a later one the same day `-2`, `-3`: R-239), whose `Reviewed up to: <commit>` line starts the next one's range; its findings take the next R-ids. `verify:commit` says when one is due and `npm run test:report` how many product commits have come since; "about 6 units" is counted as 6 commits that change product code, not counting a commit whose subject starts by naming a review's findings (`fix: review F1-F4 of …`, `docs: review note F1 …`: every form in `git log`). A unit is one to three commits, so the count errs early; a review fix named only later in a subject still counts. *Amended 2026-11-15 (the owner, in conversation: "Do both"):* nor a commit whose subject names one of the last report's own findings (`refactor: R-483, R-484: …`; the report's `#### R-nn` headings): that report's fix-up is reviewed commit by commit, and counting it made the next scoped review due on its own fixes (9 commits after the 2026-11-14 report, every one its fix-up or their reviews' fixes).
2. **It replaces the 7-day periodic review and its pause** (ADR 065 decision 3). A scoped review reads only what changed since the last, so it doesn't repeat the open findings the pause was there to avoid. The phase exit keeps its whole-repo review (ADR 046, `phase:exit`); a finding there that is the next phase's own work is moved into that phase's plan in `docs/phases.md` (its Status says so), as R-204–R-211 are now.
3. **Findings are handled by severity** (suggestion 3), in a scoped review and at an exit alike. *Structural* and ★: a unit each, with the full process, before more feature work. *Debt*: grouped by the files or the theme they share, a unit per group. *Minor*: a batch in one unit, or to `docs/backlog.md` with a reason when a fix costs more than it buys. A phase exits once its review's structural and ★ findings are done; its debt and minor findings are done or in the backlog.
4. **A unit that fixes a review finding is reviewed against it** (suggestion 4). The author gives the reviewer the finding's text (its R-id section, or the scoped report's); the reviewer checks that the whole finding is closed, every instance and every path it names, not only the diff, and reports a part left open as a `class` finding.
5. **Docs that drift from the code** (suggestion 5) need no new check: `docs:check` already holds every path the owner map, the accepted ADRs and the process documents name (ADR 133), and, since 2026-10-21, each entry point of the owner map to a file its row names (Q84, R-186). The review's 20 findings in that category were mostly code that does something other than its spec says, which no docs check can see; the scoped review (1) and the per-commit reviewer's item 8 are where that is caught.

**Not changed: the follow-up pass.** The session proposed skipping the second pass on a minor fix unless the fix is risky. The `pre-push` gate requires a review of the final diff, and a follow-up pass reads only the fix commits (about a minute on the smaller model, two this session); skipping it would weaken a guard (CLAUDE.md rule 7) to save little. It stays as it is.

## Where this lives

- `docs/process.md`: *The periodic review* becomes *Reviews of the code as a whole*; `docs/reviews/prompt.md` gains *Scoped review*; `docs/reviews/commit-review.md` gains decision 4.
- `scripts/arch/periodic.ts`: `scopedReview` (`productCommits` since the newest report's `Reviewed up to:`, judged by `scopedReviewState`), read by `verify:commit` and `npm run test:report` (`scripts/arch/report.ts`) in place of `reviewReminder` and `openFindings`; `phaseExitProblem` unchanged.
- `docs/phases.md`: Phase 5 lists R-204–R-211; their Status lines in `docs/reviews/2026-10-20-architecture-review.md` say they moved.

## Sync impact

None.

## Consequences

- A review finds a handful of findings while the code is fresh, in place of eighty at the end; the exit review should find little the scoped ones didn't.
- About one extra Opus reviewer per 6 units, read-only, after the full run (never beside it or beside a commit review).
- Minor findings stop costing a unit each.
- The first scoped review covers the commits since the 2026-10-20 review (`0c71825e`), which the 51st and 52nd sessions' units changed.

## Revisit if

A scoped review keeps finding nothing (lengthen the interval), or an exit review still finds structural problems a scoped review had in its range (the scoped prompt is missing something: improve it).
