# CLAUDE.md

## What this is
Local-first E2EE todo app (Tauri 2 + Vue 3, SQLite, Evolu sync). Source of truth: `docs/`. Start at docs/README.md.
Current phase: `docs/status.json`. Phase gates and exit criteria: docs/phases.md.
**Where we are and what to do next: docs/progress.md.** Read it first; update it before ending a session that changed the state.

## How to write code here (ADR 046; read this before any code change)
Read `docs/architecture.md` (who owns what, what each layer may contain, one way per job, the rules for every write, recipes) and `docs/guidance-log.md` (lessons so far) at the start of a session.
1. **Find the owner first.** Look the concept up in `docs/architecture.md` §1 and search the code for an existing implementation. Extend it; never copy it. If it doesn't fit, change the owner in the same commit. A concept with no owner gets a row in the map.
2. **Choose the layer before the code** (§2). Anything that decides a value lives in core, with unit tests.
3. **Fix the class, not the case.** For every bug: name its class, find every other instance, fix them all, add a guard. Never special-case a literal value.
4. **No swallowed errors**, and no defensive checks for things that can't happen.
5. **Never weaken a guard rail to make a change pass.** No raising `scripts/arch/baseline.json`, no rule disabled globally, no `--no-verify` without an ADR the owner accepted. One case where a rule gives a worse result gets a reasoned local exception (`docs/architecture.md` §7).
6. **Every unit of work that changes product code is reviewed before it is pushed** (ADR 047), by a fresh-context reviewer subagent (`docs/reviews/commit-review.md`); the `pre-push` hook enforces it. Commit often; push at the end of each unit of work (one finding, feature or fix), and at least at the end of every session.
7. **Learn from every issue** (a review finding, a bug, an escape, a check that fired on good code): ask how the guidance could have prevented it, and write the answer in `docs/guidance-log.md` when it teaches something about a class of mistake (a review note fixed or answered in its commit message needs no entry; ADR 121). Improve `docs/architecture.md` or the review checklist yourself; propose changes to these rules, thresholds or banned patterns to the owner.
8. **Use judgement.** The rules are defaults with reasons, not a cage. When one doesn't fit a case, say so and why (a reasoned exception, or a proposal to change the rule) rather than contorting the code or working around the check silently. The sync rules (§4) and the layer contracts (§2) protect data: raise doubts about those with the owner before writing code.

## Non-negotiables
- Spec first: behavior changes edit docs/spec/* (with [AREA-NN] IDs) BEFORE code, in the same commit.
- Tests name the spec IDs they cover: it('[DROP-04] ...').
- Tests run in two tiers on both machines (ADR 042, the owner's choice, 2026-10-01). Before each commit: `npm run verify:fast` (the `pre-commit` hook refuses a tree it hasn't passed on, ADR 054; checks, all unit tests, the E2E tests the change affects in Chromium, chosen from recorded coverage, unless that is the whole suite, which it leaves to the full run (ADR 121); snapshots when ui, core or filter changed; only the docs and spec checks, plus unit tests for `docs/spec`, when only docs changed; it says what it chose and why, ADR 048). After every 2–4 units of work that changed product code, and before a session ends: `npm run verify:commit` in the background (the full `npm run verify` in a separate checkout, which also records the coverage map; ADR 121). Each unit is still committed separately and pushed after its review, so a batch's failure can be bisected. Report a failure, an ESCAPE or a FLAKY line at once and fix it next; an escape gets a fix in `scripts/test-impact/choose.ts` with a test. A session ends only when a full run has passed on its last commit that changed more than `docs/` (`verify:commit` skips docs-only commits itself, ADR 042).
- Never hand-edit docs/generated/*. Run `npm run docs:gen`.
- No colors/fonts/radii/sizes/shadows outside packages/ui/tokens.css.
- UI never calls mutations directly — only commands from packages/core/src/commands.
- `core` and `filter` never import Vue, Tauri, DOM, or Evolu (only the StorageAdapter interface, `@cinnabar/storage/adapter`).
- Every user action has a command and a keyboard path.
- Decisions (owner's rule, 2026-09-30): an ADR comes before the code. If the conversation settled every point, write it as `accepted (by owner, <date>, in conversation)` and build. If it has details the owner hasn't seen, write it as `proposed`, show it, and build only after the owner accepts. If a point isn't settled, ask; don't decide it in the ADR. Never mark an ADR accepted on your own judgement.
- Unsure? Add to docs/open-questions.md and ask. Do not invent behavior.
- The display name appears only in packages/core/src/app-info.ts.

## Tooling notes
- npm workspaces (ADR 015), Node pinned in .nvmrc. Run a package script with `npm run <x> -w @cinnabar/<pkg>`.
- TypeScript 7 (`@typescript/native`, the `tsc` binary) does all type checking. The `typescript` package is aliased to `@typescript/typescript6` (binary `tsc6`) only because tools like typescript-eslint, dependency-cruiser and later vue-tsc need the classic TS API, which TS 7 doesn't ship. Same setup as the Evolu repo.
- Two development machines, the Mac and a Linux VPS (see docs/progress.md → Resuming a session): pull before starting. `E2E_WORKERS` overrides the Playwright worker count, and `E2E_SLOW_MACHINE=1` tests a pre-built app with longer waits (both set on the VPS). Visual snapshots run only on macOS.
- npm 11 blocks dependency install scripts until approved: `npm install-scripts ls`, then `approve` or `deny`. Approvals live in package.json `allowScripts` and are pinned to exact versions.

## Commands
npm run verify (everything below) | npm run verify:fast (before a commit, ADR 042) | npm run verify:quick (all but the Evolu run, E2E and visual) | npm run test:evolu (core tests again on Evolu, ADR 049) | npm run test:perf (the performance budget, alone; full run only, ADR 051) | npm run verify:commit (full verify of a commit in ~/cinnabar-verify, records the coverage map) | npm run test:report (test health, ADR 042) | npm test | npm run e2e | npm run visual (-- --update) | npm run story | npm run dev
npm run arch:check (structural checks vs the ratchet baseline, ADR 046) | npm run arch:ratchet (lower the baseline after a fix) | npm run review:record -- <result.json> (store the review of the unpushed work, ADR 047)
npm run spec:check | npm run phase:exit | npm run docs:gen | npm run docs:check | npm run gen | npm run bench | npm run schema:snapshot
macOS app: `cd apps/app && npx tauri build --debug --bundles app` (or `npx tauri dev`).
Dev-only URL hooks: `?seed=fixture&today=2026-09-27` (fixture data, fixed date), `?seed=large`, `?linger=1500` (shorter leave-the-view countdowns), `?dblclick=100` (a shorter wait for a second click).

## Done checklist (put in every summary)
Architecture: the baseline total and its change (`npm run arch:check`), review findings deferred, guidance-log entries added · Spec IDs touched · tests added/changed · CHANGELOG entry · ADRs · deviations from docs/design · open questions · test report (`npm run test:report`: time and its trend, tests that got slower, escapes, flaky tests, slowest tests; one proposed test improvement when there's a clear one).
