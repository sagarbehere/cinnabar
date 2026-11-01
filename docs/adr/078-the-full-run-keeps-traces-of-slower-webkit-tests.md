# 078. The full run keeps the traces of WebKit tests that came out SLOWER

- Status: accepted (by owner, 2026-10-11, in conversation: the proposal in `docs/progress.md` as written, to record WebKit traces in the full run, keep only those of tests that come out SLOWER, and measure the cost); superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-11
- Amends: ADR 066 (what the full run reports beside a SLOWER line)

## Context

About one Mac full run in five has a WebKit test take 3–4× its usual time (ADR 045's SLOWER line). ADR 066 linked some of these to WebKit's own faults, but since 2026-10-11 several came with no fault reported (`view-editor.spec.ts:86`, `today.spec.ts:6`, `view-editor.spec.ts:6`), once with nothing else running on the machine. They never reproduce alone (dozens of runs of each), and a slow test that passes keeps no trace (`retain-on-failure`), so there is nothing to read.

## Decision

1. The full run (`verify:commit`) records a trace of every WebKit test: `playwright.config.ts` turns `trace: 'on'` on for the WebKit project when the full run sets `E2E_WEBKIT_TRACE`. `verify:fast` and ad-hoc runs don't, and Chromium keeps `retain-on-failure`.
2. After the run, the traces of the WebKit tests reported SLOWER are copied to `<VERIFY_DIR>/traces/<commit>/`, and the run names each one's path beside its SLOWER line. The rest stay in the full-run checkout's `test-results/` until the next run clears them. The kept folders of the newest 10 commits stay.
3. Every full run reports what the traces cost: how many and how many MB. The time cost shows in the run's duration, compared in `npm run test:report`.

### What makes each rule true

- Decision 1: `WEBKIT_TRACE_ENV` in `scripts/test-impact/trace-env.ts` (a module with no imports, so the config loads nothing else of the scripts; review F3), read by `playwright.config.ts` and set by `scripts/verify-commit.ts` whenever the end-to-end step runs.
- Decision 2: `tracesFromReport` (each test's trace from the JSON report, the last attempt's, through `walkReport` in `runlog.ts`, the one walker of a report; review F1), `keepTraces` (copies them, and says when a test has none rather than leaving it out), `pruneTraces` (`KEPT_TRACE_RUNS`), all in `scripts/test-impact/traces.ts`; `verify-commit.ts` only wires them.
- Decision 3: `traceCost`, printed by `verify-commit.ts`.
- The snapshot run has its own output folder (`outputDir: 'test-results/visual'`; since the full run in parallel, `test-results-visual` beside it, as the two run side by side in `playwright.visual.config.ts`): Playwright clears its output folder when it starts, and the snapshot step runs after the end-to-end one, so in the first traced run (`8192dc5`) every trace was gone before the analysis read it. The same had always deleted a failed end-to-end test's own trace (`retain-on-failure`) in both tiers.
- Measured on `8192dc5`: the run took 6.3 min, as the untraced runs before it (6.2–7.1 min); one WebKit trace is about 1.3 MB, so a run's are about 250 MB, held until the next run.
- Tests: `scripts/test-impact/traces.test.ts`.

## Sync impact

None: tooling only.

## Revisit if

The first runs show a cost that matters: more than about a minute added to a full run, or traces in the gigabytes. Then record traces for a sample of runs instead. Also revisit once the slowdowns are explained.
