# 067. Both test tiers check that Playwright's browsers launch before their end-to-end steps

- Status: accepted (by owner, 2026-10-10, in conversation: the principle first, then the mechanism as written: a launch rather than a folder check, a step named `browsers`, the other steps still run, no escape analysis); superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-10
- Amends: ADR 042 (what the tiers run and report), ADR 048 (the full run's steps and their names)

## Context

On 2026-10-10 an experiment with another Playwright version deleted 1.63.0's Chromium headless shell (`chromium_headless_shell-1243`) from the shared browser cache. The next full run (`7ebef9a`) failed every Chromium test at launch, and reported each as an ESCAPE and the snapshots as an escape: a setup fault named as the chooser's fault (guidance log, the WebKit entry).

Measured on the Mac (Playwright 1.63.0):
- `npx playwright install --dry-run chromium webkit` lists the install folders (0.36 s), but a folder can be present and still not be the one Playwright launches: the full Chromium folder was there and the headless shell, which headless tests use, was gone. A listing is the "checked by appearance" the guidance log warns about.
- Launching and closing each browser through `@playwright/test` (`chromium.launch()`, `webkit.launch()`) takes 92 ms and 218 ms when they're installed. With an empty `PLAYWRIGHT_BROWSERS_PATH` it fails in 1–6 ms with "Executable doesn't exist at …/chromium_headless_shell-1243/…": the exact binary the tests would have used.

## Decision

1. **Before its end-to-end step, each tier launches every browser it is about to use**, with the Playwright of the checkout that runs the tests:
   - `verify:fast`: Chromium (its end-to-end tests and the snapshots both use it), only when it will run either;
   - `verify:commit`: Chromium and WebKit, in the full-run checkout (`~/cinnabar-verify`), which can have another Playwright version after a `package-lock.json` change.
2. **A browser that doesn't launch fails the run with a step named `browsers`.** The tier prints which browser, Playwright's first line of error, and the fix (`npx playwright install chromium webkit`, then this check again). The end-to-end and snapshot steps don't run; the other steps (checks, unit tests, the performance budget, the Evolu run) still do, so their results are known.
3. **No escape, flaky or SLOWER analysis for a run whose browsers failed**, and it says so ("the browsers didn't launch: no escape analysis"). The coverage map stays as it was (no end-to-end step passed, as ADR 048 already requires).
4. The run is logged like any failed run (`failedSteps: ['browsers', …]`), so the commit gate (ADR 054) and "a session ends on a passed full run" treat it as failed.

### What makes each rule true

- Rule 1: `scripts/check-browsers.ts` (an entry point: launches the browsers named on its command line and prints the result) run by each tier with `cwd` set to the checkout under test; which browsers a tier needs is `browsersFor()` in `scripts/test-impact/browsers.ts`, unit-tested in `scripts/test-impact/browsers.test.ts`.
- Rule 2: `withoutBrowserSteps()` in `scripts/test-impact/analysis.ts` removes `e2e` and `visual` from the full run's steps when the check failed; tested in `scripts/test-impact/analysis.test.ts` with the full and the docs plans. The message is `browserNote()` in `browsers.ts`, tested.
- Rule 3: `verify-commit.ts` skips `checkEscapes`, the flaky and the SLOWER reports when `browsers` is among the failed steps; `checkEscapes` itself is unchanged (with no results and no `visual` step it would report nothing anyway, but the run says why).
- Rule 4: unchanged code (`appendRun`, `passedOn`).

## Where this lives

`scripts/test-impact/browsers.ts` (new), `scripts/check-browsers.ts` (new entry point), `scripts/test-impact/analysis.ts`, `scripts/verify-fast.ts`, `scripts/verify-commit.ts`: the "Which tests a change can affect (the test tiers)" row of `docs/architecture.md` §1 gets `browsersFor()`/`browserNote()`. Scripts layer (§2): the entry point only wires.

No spec IDs; ADR 042's and 048's other rules are unchanged.

## Sync impact

None.

## Consequences

- A missing or broken browser shows as one clear line, not as dozens of ESCAPEs.
- Each run costs ~0.3 s more (two launches).
- A browser that launches but then fails on a page still shows as test failures, as today.

## Revisit if

Playwright gains a reliable "are the browsers installed" check of its own, or the check itself starts failing on good setups.
