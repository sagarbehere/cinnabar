# 114. The agent's hook refuses test tools while a full run goes

- Status: **accepted (by owner, 2026-10-15, in conversation)**: the hook refuses `npx`, `tsc`, `vitest` and `playwright` while a live full run holds its lock; `npm run` scripts keep ADR 085's wait. Corrected 2026-10-16 (R-97): when this was accepted only `test`, `typecheck`, `arch:check` and `verify:fast` waited, not every `npm run` script; since Q61 (ADR 085's amendment) every one that starts a test or check tool does, so letting `npm run` through holds.; superseded by ADR 134 (the process is in `docs/process.md`); amended by ADR 257 (the refusal names the run by `runningFullRun`'s words)
- Date: 2026-10-15
- Amends: none (extends ADR 046's agent guard and ADR 085)

## Context

While a full run (`verify:commit`) goes, nothing else may run tests or checks on the machine: its timings would measure the load (ADR 065). ADR 085 made `npm test`, `npm run typecheck` and `npm run arch:check` wait for it, but a tool started directly (`npx tsc`, `npx vitest`) doesn't pass through those scripts. Three times now (guidance log, 2026-10-13, 2026-10-14, 2026-10-15) the agent ran one beside a full run, each caught only on reading back the command; a habit didn't hold.

## Decision

1. The Claude Code `PreToolUse` hook (`scripts/review/guard-hook.mjs`, which already refuses skipping the git hooks and editing the baseline, ADR 046) refuses a Bash command that starts `npx`, `tsc`, `tsc6`, `vitest` or `playwright` at a command's position (the start, or after `;`, `&`, `|`, `(` or a newline, with environment assignments and words that run a command, `then`, `do`, `else`, `time`, `env`, `xargs`, `nice`, `exec`, `timeout <n>`, allowed before it) while a full run holds the lock and its process is alive. Quoted text and heredocs don't count (a commit message, a `pgrep` pattern). `npm run …` isn't refused: those scripts wait for the run themselves (ADR 085).
2. Whether a run holds the lock is `tier-lock.ts`'s own reading (`runningFullRun`, on `holder`), loaded by the hook only when a command starts one of those tools, so other calls cost nothing more.
3. The refusal says which run it waits for and to wait for the run's notification.

## Where this lives

`scripts/review/guard.mjs` (`startsTestTool`, `fullRunRefusal`), `scripts/review/guard-hook.mjs`, `scripts/test-impact/tier-lock.ts` (`runningFullRun`); tests in `scripts/review/guard.test.ts` (what it must refuse, and what it must let through: no run, a quoted name, a file named after a tool, `npm run`) and `scripts/review/guard-hook.test.ts` (the hook process itself, against a lock in a folder of its own, `TEST_IMPACT_DIR`: held, gone, none). `docs/architecture.md` §1's test-tiers row and §6 name it.

## Sync impact

None.

## Consequences

The rule holds without a habit. A tool started some other way (a path to a binary in `node_modules/.bin`) isn't seen; that spelling isn't used here.

## Revisit if

The agent needs to run a tool beside a full run for a reason the owner accepts.
