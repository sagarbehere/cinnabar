# 115. The ratchet names the spec IDs it takes off the e2e-only list

- Status: **proposed**. The owner said yes to the idea (2026-10-15, in conversation: "arch:ratchet could print the spec IDs it takes off the e2e-only list"); decisions 1–4 below add details the owner hasn't seen.
- Date: 2026-10-15
- Amends: none (extends ADR 046's guard rails)

## Context

`arch:check` counts, per spec file, the spec IDs whose only tests are end-to-end (`tests/e2e-only-spec-id`, ADR 046 decision 6; `e2eOnly` in `scripts/arch/collect.ts`). A unit test whose name cites an ID takes it off that list, and `arch:ratchet` lowers the count. The baseline holds only the count, so the ratchet can't say which ID went: the author finds it by grepping. Four times in two sessions a test's name claimed an ID it didn't test ([UI-55], [UI-49], [UI-62] in R-30 units 5 and 10; [UI-66] in part in unit 11), each caught only by that grep.

## Decision

1. `arch:ratchet` prints each spec ID that is e2e-only in the last commit (`HEAD`) and isn't in the working tree, with its spec file and the name of every test outside `tests/e2e/` that now cites it (file and test title), and a line asking the author to read each test against the rule before committing.
2. `arch:check`, when it fails because a count is below the baseline, prints the same lines, since that is when the author is about to ratchet.
3. The set in `HEAD` is worked out from the working tree, with each file that differs from `HEAD` (changed, added, deleted; `git diff --name-status HEAD` and untracked files) read as `HEAD` has it. Nothing new is stored: the baseline stays counts.
4. It only prints. It blocks nothing, and an ID that goes onto the list (a unit test removed) is already an increase that `arch:check` refuses.

## Where this lives

To build: `scripts/arch/collect.ts` (the e2e-only IDs as a list, not only counted; the test titles that cite an ID), a module beside it for the comparison with `HEAD` (pure, unit-tested: the IDs that left, given both trees' spec and test files), `scripts/arch/check.ts` (printing, decisions 1–2). `docs/architecture.md` §6 names it.

## Sync impact

None.

## Consequences

Checking the ratchet's work is reading its output, not a grep. A rename of a test file is read as a delete and an add, which gives the same set.

## Revisit if

The e2e-only check changes its unit (per ID instead of per file), so the baseline itself names the IDs.
