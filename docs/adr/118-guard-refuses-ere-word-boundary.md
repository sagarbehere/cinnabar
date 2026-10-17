# 118. The agent's guard refuses a word boundary in an extended-regex grep

- Status: **accepted (by owner, 2026-10-15, in conversation)**: the proposal in the guidance log (R-33, ui's barrels): "yes, add it".; superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-15
- Amends: none (extends ADR 046's agent guard, as ADR 114 did)

## Context

`grep -E` and `git grep -E` read POSIX extended regular expressions, which have no `\b`: on macOS's grep and in git grep a pattern holding it matches nothing, and "no match" reads as "nothing there". The guidance log has it twice (R-30 unit 15, 2026-10-15: a search for the store's unused members; R-33 decision 4, the same day: 74 barrel names mapped to no module), each caught only because a name known to exist came back missing. A habit didn't hold.

## Decision

1. **`scripts/review/guard.mjs` refuses a shell command that runs `grep -E`, `egrep` or `git grep -E` (`--extended-regexp` too, and in a cluster such as `-nE`) with `\b` in its pattern**, naming `-w` (a whole word) or `-P` (Perl regexes, which have `\b`) instead. The Claude Code PreToolUse hook (`guard-hook.mjs`) applies it like the other refusals.
2. It reads the command's text: `\b` in a single- or double-quoted argument of that grep, or unquoted. `-P`, `-w`, a basic-regex grep, `rg`, and `\b` in a part of the command that isn't that grep's (another command after `;`, `|` or `&&`) are let through.
3. Tests of what it must refuse and what it must let through, in `scripts/review/guard.test.ts`.

## Built

- `searchRefusal(command)` in `scripts/review/guard.mjs`: `commands()` splits the line into simple commands with their words, as the shell would quote them (a quoted `|` stays in its word; heredoc bodies dropped; `;`, `&`, `|`, `(`, backticks and newlines end a command; an unquoted backslash is kept, so an unquoted `\b` is seen). A command whose first word after environment assignments is `grep` or `egrep`, or `git` followed by its options (those that take the next word as their value, `-C`, `-c`, `--git-dir`, `--work-tree` and the like, `GIT_VALUE_OPTIONS`) and `grep`, is extended when it is `egrep` or has `--extended-regexp` or an `E` in a short-flag cluster (a word that is the value of `-e` or `-f` isn't a flag: in `grep -e -E`, `-E` is the pattern), and Perl when it has `--perl-regexp` or a `P`; an extended, non-Perl one with `\b` in any argument is refused (a pattern given as `--regexp='x\b'` too). `guard-hook.mjs` blocks with the reason (exit 2), after ADR 046's refusals.
- Tests: `scripts/review/guard.test.ts` (15 commands it refuses, among them `git -c k=v grep`, `git --no-pager grep`, `git --git-dir .git grep`; 11 it lets through, among them `-P`, `--perl-regexp`, `-w`, `grep -e -E`, a basic grep, `rg`, `git log --grep`, `\b` after `&&`, a heredoc and a Python string) and `scripts/review/guard-hook.test.ts` (the hook refuses one and lets its `-P` form through). Every branch broken once; four breaks first passed: the test's unquoted `x\\b` kept a `\b` either way (now `x\bfoo`), no case had an environment assignment (now `LC_ALL=C`), a `$(` clause was unreachable because `(` already ends a command (removed), and skipping flag-shaped words let `--regexp='x\b'` through (the exclusion is gone; the case is in the tests). The review of `0284663` found more cases with no test (`git -c`, `--perl-regexp`, `git --no-pager`) and two misparses (`git --git-dir x grep` read as no grep; `grep -e -E` read `-E` as a flag): fixed, each with its case, each broken once.

## Where this lives

`scripts/review/guard.mjs`, `scripts/review/guard.test.ts`; `docs/architecture.md` §1 (the review gate and the agent's guard row).

## Sync impact

None.

## Consequences

The searches that came back empty for a dialect reason stop at the hook with the fix named.

## Revisit if

The hook refuses a search that works (a grep whose `\b` is meant for another tool).
