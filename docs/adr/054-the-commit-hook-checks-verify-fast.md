# 054. The commit hook checks that `verify:fast` passed on what is committed

- Status: accepted (by owner, 2026-10-02, in conversation: the proposal in `docs/guidance-log.md`, "a commit after a failed `verify:fast`"); amended by ADR 122 (the hook no longer runs `arch:check` again on a tree verify:fast passed on); superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-02
- Amends: ADR 042 (how "before each commit: `verify:fast`" is enforced)

## Context

ADR 042 says `verify:fast` runs before each commit, but nothing checks it: the `pre-commit` hook runs only the quick checks, because `verify:fast` is too slow to run there. Twice in one day a commit went in after a failed `verify:fast`: once because the command chained the steps with `;`, once because its output was piped into `grep`, so `&&` read grep's exit code (guidance log, 2026-10-02). A rule that depends on how a shell line is written will be broken again.

Every `verify:fast` run is already logged in the run log (`runs.jsonl`, ADR 042) with the git tree it tested (the working tree, untracked files included) and its failed steps.

## Decision

1. **The `pre-commit` hook refuses a commit unless the run log holds a passed run on exactly the tree being committed** (`git write-tree` of the index): a `verify:fast` run, or a full run, with no failed steps. The message says to run `npm run verify:fast` and names the tree.
2. **It follows from 1:**
   - a partial commit (some changes left unstaged) is refused, because what was tested isn't what is committed: commit everything that was tested, or stash the rest and run `verify:fast` again;
   - resolving a merge conflict needs a `verify:fast` run, since the resolution is new code (a merge or a pull without conflicts doesn't run the hook);
   - an empty commit or a message-only `--amend` passes when the tree it keeps passed before.
3. **The rule lives in a tested function** (`passedOn(runs, tree)` beside the run log's other analysis); the hook's entry point only wires it (`docs/architecture.md` §2, scripts).

## Where this lives

- `scripts/test-impact/analysis.ts` (`passedOn`), `scripts/commit-gate.ts` (the entry point), `lefthook.yml` (`pre-commit`).
- The "Which tests a change can affect (the test tiers)" row of `docs/architecture.md`.

## Sync impact

None.

## Consequences

- No shell construction can skip the gate; a failed `verify:fast` can't be committed.
- The run log is per machine, so a run on the Mac doesn't let the VPS commit the same tree (it has to run its own), which is what ADR 042 meant anyway.
- Commits that change nothing `verify:fast` would look at still need a run; for docs it takes seconds.

## Revisit if

The run log becomes shared between machines, or a legitimate workflow needs to commit untested trees (then a reasoned, recorded override, never `--no-verify`).
