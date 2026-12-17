# 047. Review each unit of work before it is pushed, not each commit

- Status: accepted (by owner, 2026-10-01, in conversation); amended by ADR 070 (a result names the commit it read, and is recorded only for it); amended by ADR 121 (a second pass only after a code fix); amended by ADR 123 (test helpers are test code: not under the review gate; the seed still is); superseded by ADR 134 (the process is in `docs/process.md`); decision 3's product code widened 2026-12-09 by the owner, in conversation (Q159 of the architecture review: *Amendment*), and to what those modules import and read 2026-12-17 (R-721: *Amendment*'s second paragraph)
- Date: 2026-10-01
- Amends: ADR 046 decision 4 (a review of every commit); the owner's rule to push after every commit (2026-09-27)

## Context

ADR 046 required a fresh-context review of every commit that changes anything outside `docs/`, enforced by the `commit-msg` hook. The owner pointed out the cost:
- every commit waits for a review;
- as the work grows, so does the wait;
- an agent then saves time by committing less often, in bigger commits. Bigger commits are harder to review, so the gate would weaken what it protects.

Making the review manual was considered and rejected. Nothing forcing a structural review is how the drift the architecture review found accumulated: about 150 commits without one.

The review's cost grows with the size of the diff, not of the codebase. A coherent piece of work is also easier to judge than a single step of it.

## Decision

1. **The review gate moves from `commit-msg` to `pre-push`.** Commits are free: commit as often as the work suggests. Before a push, the reviewer looks at everything not yet on the remote, as one diff (the remote's commit to `HEAD`), and the result is recorded for exactly that diff.
2. **Push at the end of each unit of work, not after every commit.** A unit of work is one thing that stands on its own: one review finding, one feature, one bug fix with its guard. Push at least once at the end of every session, so the other machine can pull. This replaces the owner's earlier rule of pushing after every commit.
3. **Only product code needs a review.** The gate applies when the pushed range changes product code (`isCode` in `scripts/lib/paths.ts`: `packages/*/src`, `apps/*/src`, an app's page, the Tauri shell). Tests, scripts, configuration and docs alone don't need one. `arch:check`, lint, typecheck and the spec checks still run on every commit, and `verify:fast` before it.
4. **A cheaper reviewer for the gate.** The per-push review uses the faster `sonnet` model with the same checklist (`docs/reviews/commit-review.md`). The thorough architecture review (ADR 046 decision 5: every phase exit and every 7 days) stays as the safety net, with the strongest model.
5. **Measured.** Each recorded review is logged: when, how big the diff was, how many findings, and how many passes it took. `npm run test:report` shows the numbers, so the cost and the value of the gate are visible. If reviews take too long or stop finding anything, this is revisited with data.

**Unchanged from ADR 046:**
- Findings are fixed or deferred with a reason. A deferral is a `review-deferred: <id> — <reason>` line in a commit message in the pushed range; an empty commit is fine for it.
- Blockers must be fixed.
- A review is redone after any fix: a new commit changes the diff.
- Merges between the two machines carry already-reviewed work. Conflict resolutions are reviewed as part of the next push.

## Where this lives

- The gate: `scripts/review/` (`check.ts` for the `pre-push` hook, `record.ts`, `store.ts`).
- The hook: `lefthook.yml`.
- The log of reviews: in the run log's directory (`scripts/test-impact/paths.ts`).
- The rules: CLAUDE.md, `docs/README.md` and `docs/reviews/commit-review.md`.

## Sync impact

None. Development process only.

## Consequences

- Commits stay small and frequent. The review cost is paid once per unit of work, on a diff that tells a whole story.
- Work sits unpushed for the length of a unit of work, typically 20–60 minutes. The VPS sees it a little later, and a problem in an early commit is found at the end of the unit, not at once. Fixes are new commits; history isn't rewritten.
- `verify:commit` (the full background run) runs after each push rather than after each commit (since ADR 121: after about every 6 units of product code, 2–4 until 2026-10-20; and a second review pass only after a code fix). CLAUDE.md's session-end rule (a passed full run on the last commit that changed more than docs) is unchanged.

## Revisit if

`npm run test:report` shows reviews getting slow, units growing very large, or the per-push review rarely finding anything while the periodic reviews keep finding structural problems.

## Amendment (2026-12-09: the owner, in conversation, Q159 item 1 of `docs/reviews/2026-12-09-architecture-review.md`, "All as recommended")

Decision 3's product code also counts what ships and runs from outside a package's or app's `src` (R-653): the files an agent download carries from the repository (its `install.sh`, which root runs on Linux, its README and the project's licences), the relay in `infra/relay` (but its README and lockfile), and the modules that make a download (`scripts/lib/agent-package.ts`, `scripts/lib/node-pin.ts`). The measured failure: a root-run script no gate watched. `arch:check`'s tools read `infra` too, its code held to the size limits, `catch-to-fallback` and the signatures that apply everywhere. `isCode` stays the one definition; a test derives the relay's files from the deploy's copy.

The owner, 2026-12-17, in conversation (R-721 of `docs/reviews/2026-12-17-scoped-review.md`): "Narrow, then derive." The modules that make a download **and what they read** are product code: every module `scripts/lib/agent-package.ts` imports for its code, followed through its relative imports, derived; and the repository files they read, listed beside the names those modules use (`DOWNLOAD_READS` in `scripts/lib/download-files.ts`: the download's install script and README, the licences, the project's links, the service app's launcher and icon; a test holds every repository file the modules name to that list, or to a short reasoned list of reads that ship nothing). Narrowed first, so the derivation doesn't take in the release and deploy tools: the signing steps a download needs are `scripts/lib/mac-signing.ts`, apart from `release.ts`; the repository's root and the download's files are `download-files.ts`, apart from `paths.ts`. A test holds the derivation to esbuild's own reading of the bundle.
