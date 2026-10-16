# 123. Test helpers, duplicates and failures only Evolu finds

- Status: **accepted (by owner, 2026-10-16, in conversation)** for decisions 1–3, the owner's answers to Q58, Q59 and Q62 (c) in `docs/reviews/2026-10-16-decisions.md`. Decision 4 (Q62 (b)) is **proposed**: the owner's answer tied it to verify:fast's 90 s budget, which ADR 122 removed, so it is asked again.
- Date: 2026-10-16
- Amends: ADR 046 (decision 8's guard rails: what counts as test code; jscpd covers unit tests), ADR 047 (the review gate's scope: test helpers aren't product code), ADR 049 (an Evolu-only failure is counted)

## Context

The 2026-10-16 review found "what counts as test code" defined five times, disagreeing (R-99): `TEST_CODE` in `scripts/arch/signatures.ts`, a copy in `eslint.arch.config.js` (`NOT_TESTS`), `isTestFile`/`isCode` in `scripts/lib/paths.ts`, and two dependency-cruiser configs. `apps/app/src/state/testing.ts` is a test helper to the cruiser but product code to the signatures, the size limits and `isCode`; `packages/*/src/testing.ts` is exempt from the signatures, yet `isCode` is true for it, so a change to a test helper alone asks for a spec change or a waiver and a review. It also found that jscpd skips every unit test although ADR 046 says it covers tests (R-100), and that a change breaking a test only on Evolu (or only the performance budget) is a failed step of the full run but never counted (Q62).

## Decision

1. **Test helpers are test code; the seed is product code (Q58 (c)).** One list, `TEST_SUPPORT` in `scripts/lib/paths.ts` (the §1 owner of path kinds): `packages/*/src/testing.ts`, `packages/*/src/arbitraries.ts` and `apps/*/src/**/testing.ts`. `isTestCode(path)` is a test file, a story, or test support. `isCode` (the spec-before-code rule and the review gate) leaves test code out; the signatures and the structural ESLint pass take their test-code list from the same place; the cruiser's `test-helpers-only-in-tests` also refuses a core module that imports core's `testing.ts`. `packages/core/src/seed/` stays product code: it runs in the app's dev build (`?seed=fixture`). A test checks every tool agrees on sample paths.
2. **jscpd checks unit tests (Q59 (a)),** as ADR 046 says, after measuring; copies are folded, or a raise cites an ADR (R-100).
3. **A failure only Evolu or the performance budget finds is counted (Q62 (c)).** The full run records a failed `test:evolu` or `test:perf` step as its own kind of escape, and `npm run test:report` counts it, so the evidence for decision 4 builds up.
4. **(Proposed) verify:fast runs `test:evolu` when `packages/core` or `packages/storage` changed (Q62 (b)).** Measured 2026-10-16: `test:evolu` takes 21.8 s on the Mac (ten files since Q60). verify:fast is about 25 s since ADR 122, so a core change's check before a commit would take about 47 s. Recommended: not yet: count first (decision 3), and turn this on when the count shows Evolu-only failures reach commits.

## Where this lives

- Decision 1: `scripts/lib/paths.ts` (`TEST_SUPPORT`, `isTestSupport`, `isTestCode`, `isCode`), `scripts/arch/signatures.ts` (`TEST_CODE` from it), `eslint.arch.config.js`, `.dependency-cruiser.arch.mjs`; the agreement test in `scripts/lib/paths.test.ts`. R-99.
- Decision 2: `scripts/arch/collect.ts` (jscpd's ignore list), `docs/architecture.md` §6. R-100.
- Decision 3: `scripts/test-impact/analysis.ts` (`checkEscapes`), `scripts/test-report.ts`.

## Sync impact

None.

## Consequences

- A change to a test helper alone needs no spec change, waiver or review, like a change to a test; the seed's changes are still reviewed.
- Copied test setup shows in `arch:check`'s duplicated lines.
- `test:report` shows how often a failure only the Evolu run or the performance budget finds reaches a commit.
