# 163. A test run owns its temporary folder, and a test's folder has one maker (B-33)

- Status: **accepted (by owner's delegation, 2026-10-20)**: the owner asked for one owner of a test's temporary folder, every `mkdtempSync` moved to it, a guard, and the causes of the Chromium profiles and the `contract-734-*` folders found (2026-10-21); the mechanism is D13 of `docs/reviews/2026-10-20-delegated-decisions.md`
- Date: 2026-10-21

## Context

On 2026-10-21 the owner cleared 12,567 folders the tests had left in the system's temporary folder. Measured that day:
- **Our tests:** 17 test files and `tests/sync/relay.ts` call `mkdtempSync` themselves; five never remove what they make (`tier-lock.test.ts` one folder per test, 5,192 of them; `traces.test.ts`, `build-info.test.ts`, `open.test.ts`, `arch.test.ts`).
- **Playwright's Chromium profiles** (`playwright_chromiumdev_profile-*`): Playwright removes a browser's profile when it closes the browser, or in its exit handlers. A run killed with SIGKILL runs neither: killing an end-to-end run after its first test left one profile per worker (4 of 4). A run that passes, fails, or times out leaves none (the whole Chromium project, a spec with forced timeouts, the snapshots, the browser check: none). They come from killed runs (a Bash call's timeout, a stopped background task; B-32's class).
- **`contract-734-*`:** ADR 096's probe made one per run in a child process; the probe went with Evolu 8.22.1 (a74dca1, 2026-10-18). Nothing makes them now.
- **Found on the way:** workbox-build 7.4 (under vite-plugin-pwa) writes the unbundled service worker to `tempy.file()` (`<tmp>/<hash>/sw.js`) and never removes it: one folder per production build of the web app (the offline test's, the full run's `build:e2e`, a deploy).

- **Found by decision 1's first runs:** two Evolu replicas in one process that aren't `isolated` share its shared worker and the first one's folder, so `open.test.ts`'s file replica wrote its database to the other's folder (the temporary folder itself) and left its own empty (the `lasting-*` folders); a browser launch that fails before finding its executable (`browsers.test.ts`'s check with no browsers) leaves the profile and artifacts folders Playwright made first; tsx (`tsx-<uid>`) and Node's compile cache keep caches in the temporary folder on purpose.

A check that only names our prefixes misses the next tool's debris and confuses two runs at once (`verify:fast` beside the full run share one temporary folder).

## Decision

1. **Each test run has its own temporary folder.** The global setup of Vitest and of each Playwright config (end-to-end, snapshots, chaos) makes `cinnabar-run-<pid>-*` in the temporary folder and points `TMPDIR` (and `TMP`, `TEMP`) at it; the workers, the browsers they launch and the processes they start inherit it, so whatever any of them leaves lands there. Playwright's `webServer` starts before the global setup, so the server isn't in it (the web build's own folder, decision 3, covers its build). At the run's end the folder must be empty but for the tools' caches (`TOOL_CACHES`: tsx's and Node's compile cache, made again once per run): what else is left is named, fails the run, and is removed with the folder. A run folder whose process is gone (a killed run, with its Chromium profiles) is removed when the next run starts.
2. **A folder is made only by `tempDir(name)`** (`scripts/lib/temp-dir.ts`): `cinnabar-<name>-*`, removed when disposed (`using`). A test takes `testDir(name)` (removed when the test ends) or `fileDir(name)` (when the file ends), from `tests/setup/test-dir.ts`; a resource that outlives one test (the test relay, the offline test's build) holds a `tempDir` and disposes it when it closes. Signature `temp-dir-by-hand`: `mkdtemp` anywhere but `temp-dir.ts`.
3. **The web build gives workbox a folder of its own** (`apps/app/vite.config.ts`, plugin `workbox-temp`): the temporary folder (`redirectTemp`, as the run's) points at a `tempDir` from the build's start until its last step, which removes it. workbox-build resolves the temporary folder once, when it is first loaded in that step, so it writes there. Decision 1 holds the offline test's build to it.
4. **Nothing for `contract-734-*`:** its maker is gone; decision 1 would catch it.
5. **The browser check** (`scripts/check-browsers.ts`, ADR 067) launches inside a `tempDir` of its own, so a failed launch leaves nothing; `open.test.ts`'s file replica is `isolated`, and `openEvoluNode` refuses a shared instance on a file in another folder than the shared worker's, where its database would not go.

## Consequences

- A test or a tool that leaves anything fails the run that made it, with the names, and leaves nothing behind.
- The killed run's other leftovers (its server on port 1520, `test-results/`) stay B-32's.

## Where this lives

`scripts/lib/temp-dir.ts` (`tempDir`, `startTestRun`), `tests/setup/test-dir.ts`; `tests/setup/run-folder.ts` (the global setup of Vitest and every Playwright config; Playwright's own file went with the coverage map, ADR 205); the configs; signature `temp-dir-by-hand`; `apps/app/vite.config.ts`.
