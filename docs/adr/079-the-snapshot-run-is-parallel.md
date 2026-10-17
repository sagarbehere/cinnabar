# 079. The snapshot run is parallel

- Status: accepted (by owner, 2026-10-11, in conversation: "feel free to go ahead with any test improvements, especially if it reduces the testing time without sacrificing testing effectiveness"; this ADR is that case, measured below); superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-11

## Context

`verify:fast` ran all 194 end-to-end tests in 146 of its 186 logged runs. Every run that changes ui, core or filter also runs the 81 snapshots (ADR 048), and so does every full run. The snapshots took 75 s on one worker. They are all in one file (`tests/visual/stories.spec.ts`), and `playwright.visual.config.ts` didn't set `fullyParallel`, so Playwright ran them one after another.

Measured on 2026-10-11 (Mac, 14 cores):
- **The snapshots** (twice each): 75–76 s on 1 worker, 21–22 s on 4, 15 s on 7 (Playwright's default here, half the cores). All 81 passed every time.
- **The same checks:** a visible change (the accent colour, blue to red) failed the same 2 stories in parallel and in serial. Re-recording every baseline in parallel and in serial gave byte-identical files. Both re-recordings changed `settingsscreen-story-vue-1`, and the serial one `-7` too, within the threshold: those two drift on any re-record, whatever the worker count.
- **The end-to-end tests, for comparison:** Chromium, 194 tests: 107 s and 138 s on 4 workers, 132 s and 145 s on 7. More workers don't help there, so they stay at 4.
- **Leads checked first, and ruled out:**
  - Import lines: replaying the 79 "all" runs since 2026-10-08 from the run log, 71 changed an import's names, and none would have chosen fewer tests without that.
  - A function body sharing a line with code that runs on load: none of the 79 would have chosen fewer tests either.

  Each of those runs changed a line that more than half the tests really run (the store's start-up, a command's definition, a template).

## Decision

1. `playwright.visual.config.ts` sets `fullyParallel: true`, with Playwright's default worker count. This holds for `verify:fast`, the full run, and `npm run visual -- --update`.
2. The end-to-end run keeps its 4 workers.

### What makes each rule true

- Decision 1: `fullyParallel: true` in `playwright.visual.config.ts`. Each story opens its own page from the static build, so the tests share nothing.
- Decision 2: unchanged, `workers` in `playwright.config.ts`.

## Consequences

About 60 s less in every run that takes snapshots: `verify:fast` for ui, core or filter changes, and every full run.

## Revisit if

A snapshot fails in parallel and passes alone. That would mean stories share state, and parallelism found it.
