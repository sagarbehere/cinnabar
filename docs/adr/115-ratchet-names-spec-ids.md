# 115. The ratchet names the spec IDs it takes off the e2e-only list

- Status: **accepted (by owner, 2026-10-15, in conversation)**: the idea first ("arch:ratchet could print the spec IDs it takes off the e2e-only list"), then decisions 1–4 as written. Built 2026-10-15 (below).; superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-15
- Amends: none (extends ADR 046's guard rails)

## Context

`arch:check` counts, per spec file, the spec IDs whose only tests are end-to-end (`tests/e2e-only-spec-id`, ADR 046 decision 6; `e2eOnly` in `scripts/arch/collect.ts`). A unit test whose name cites an ID takes it off that list, and `arch:ratchet` lowers the count. The baseline holds only the count, so the ratchet can't say which ID went: the author finds it by grepping. Four times in two sessions a test's name claimed an ID it didn't test ([UI-55], [UI-49], [UI-62] in R-30 units 5 and 10; [UI-66] in part in unit 11), each caught only by that grep.

## Decision

1. `arch:ratchet` prints each spec ID that is e2e-only in the last commit (`HEAD`) and isn't in the working tree, with its spec file and the name of every test outside `tests/e2e/` that now cites it (file and test title), and a line asking the author to read each test against the rule before committing.
2. `arch:check`, when it fails because a count is below the baseline, prints the same lines, since that is when the author is about to ratchet.
3. The set in `HEAD` is worked out from the working tree, with each file that differs from `HEAD` (changed, added, deleted; `git diff --name-status HEAD` and untracked files) read as `HEAD` has it. Nothing new is stored: the baseline stays counts.
4. It only prints. It blocks nothing, and an ID that goes onto the list (a unit test removed) is already an increase that `arch:check` refuses.

## Built

- **The comparison** (pure): `scripts/arch/e2e-only.ts`: `e2eOnlyIds(tree)` (the list itself; `collect.ts` counts it per spec file, as before), `leftE2eOnly(head, now)` (the IDs that left, each with the titles of the tests outside `tests/e2e/` that cite it in the working tree, through spec-check's `testTitles`), `describeLeft` (the lines, ending with the line asking the author to read each test; nothing when no ID left), and `filesAtHead` (decision 3: the working tree's files with each changed one as HEAD has it, an added one left out, a deleted one put back, matched against the same globs; a status it doesn't read throws). Tests: `scripts/arch/e2e-only.test.ts`.
- **Reading HEAD** (decision 3): `leftSinceHead(repo)` in `scripts/arch/collect.ts`, from `changesAgainstHead()` (`scripts/lib/git.ts`, `git diff --name-status --no-renames -z HEAD` and untracked files, tested in `scripts/lib/git.test.ts`) and `git show HEAD:<path>`. That helper is now the one way to list the working tree's changes: `spec:check` and the strict snapshots used two copies of the path-only form.
- **Printing** (decisions 1–2): `scripts/arch/check.ts`, whenever a count is below the baseline, with `--ratchet` or without (the failing check), after the exceptions. It blocks nothing (decision 4). Run on the repo first: a unit test's title changed to cite [UI-29] (e2e-only) made `arch:check` name [UI-29], `docs/spec/ui.md` and that test, then fail below the baseline; the unchanged tree printed no such line.

## Where this lives

`scripts/arch/e2e-only.ts` (the list and the comparison with `HEAD`, pure, tested in `scripts/arch/e2e-only.test.ts`), `scripts/arch/collect.ts` (`leftSinceHead`: reading both trees), `scripts/lib/git.ts` (`changesAgainstHead`), `scripts/arch/check.ts` (printing, decisions 1–2). `docs/architecture.md` §6 names it.

## Sync impact

None.

## Consequences

Checking the ratchet's work is reading its output, not a grep. A rename of a test file is read as a delete and an add, which gives the same set.

## Revisit if

The e2e-only check changes its unit (per ID instead of per file), so the baseline itself names the IDs.
