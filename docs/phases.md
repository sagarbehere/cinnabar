# Phases, exit criteria and quality gates

The current phase is in [status.json](status.json). **Phase gates are real:** a phase starts only when the previous phase's exit criteria pass. `status.json` holds the phase in progress. During a phase, `npm run spec:check` reports its untested IDs as a to-do count. To leave a phase, `npm run phase:exit` must pass (every ID of the phase has a test) along with the phase's other exit criteria; then bump `status.json`.

## Repository layout

```
/
├─ CLAUDE.md                 # agent rules
├─ docs/                     # source of truth
├─ packages/
│  ├─ core/                  # domain: schema, mutations, hierarchy, ordering, drop rules, commands (no UI, no platform APIs)
│  ├─ filter/                # AST types, text parser, SQL compiler, inverter, formatter
│  ├─ storage/               # adapter interface + Evolu adapter (+ fallback adapter if needed)
│  └─ ui/                    # Vue components, tokens.css, composables (no business rules)
├─ apps/
│  ├─ app/                   # Tauri 2 app (desktop + mobile) + web build
│  └─ agent/                 # Node service: headless replica + MCP server for Hermes
├─ infra/relay/              # relay deployment, Cloudflare tunnel notes
├─ infra/web/                # the web app's deploy (Cloudflare Pages)
├─ tests/e2e/                # Playwright (web build), keyboard-only flows; tests/visual/, the snapshots
├─ tests/sync/, tests/chaos/ # two replicas through a relay; the chaos tests (ADR 156)
├─ tests/integration/        # rules across packages, and the scripts' spec IDs
└─ scripts/                  # spec-check, docs generators
```

Dependency rules, enforced by `.dependency-cruiser.cjs` (`npm run lint:deps`) and eslint:
`ui → core, filter` · `app → ui, core, filter, storage` · `agent → core, filter, storage` · `core → filter, storage (interface only: @cinnabar/storage/adapter)` · `filter → nothing`.

## Phase 0 — Bootstrap and spike

1. Monorepo, `docs/` tree, ADRs 001–013, CLAUDE.md, hooks, CI skeleton, `spec:check`, `docs:check`.
2. **Evolu spike** in `spikes/evolu/` (thrown away afterwards), all on the owner's Mac. Each gate's pass/fail goes in ADR 014:
   - **G1:** works from Vue 3 inside a Tauri macOS window (reactive live-query composable, about 30 lines).
   - **G2:** a Kysely query with a recursive CTE and a raw read-only WHERE fragment runs through Evolu's query API and re-runs live on change.
   - **G3:** data persists in a **Home Screen web app in iOS Safari** (the PWA, ADR 016) across force-quit and relaunch, and restore from the mnemonic works. Checked on the owner's iPhone against a build served over HTTPS. The storage-pressure check moves to Phase 5.
   - **G4:** the relay runs **on localhost** and two app instances sync through it (a plain Node process on the Mac; Docker Desktop not required, OQ-08). The Cloudflare tunnel and idle-keepalive check move to Phase 4.
   - **G5:** a **headless Node replica** (native SQLite) syncs bidirectionally with the app using the same mnemonic. This proves the Hermes path.
   - **G6:** per-property merge approach decided (`props` JSON vs a `task_prop` table).
   - **Exit:** all gates pass (use Evolu), or ADR 014 says which failed and switches to the fallback sync ([spec/sync-security.md](spec/sync-security.md)). **Result (2026-09-27): all six gates passed; see ADR 014.**
   - Until Phase 4 the macOS app runs **local-only**: sync is disabled by config, but data is stored through the Evolu adapter, so turning sync on later needs no migration.

## Phase 1 — Core and filter, no UI

`packages/filter` (AST, parser, formatter, compiler, inverter) and `packages/core` (mutations, hierarchy, ordering, cycle repair, drop rules, command registry, undo) against an in-memory SQLite adapter, plus fixtures.
**Exit:** all FILT, INV, TREE, DROP and CMD IDs due in phase 1 are tested; round-trip property tests pass; the perf benchmark meets budget. **Result (2026-09-27): passed.**

## Phase 2 — macOS app: list, detail, keyboard

Tauri shell, tokens, AppShell, Sidebar, TaskList (virtualized, tree, context and flat modes), TaskRow, DetailPane, property editors, CommandPalette, the full keymap, undo toasts, built-in views.
**Exit:** keyboard-only E2E covers create / nest / complete / edit properties / switch views / undo. Histoire stories and snapshots exist for all components. **Result (2026-09-27): passed.**

## Phase 3 — Views, drag and drop, properties settings

View editor (Builder / Text / SQL), Pin as view, sidebar groups, drag to re-nest, drop onto views with a callout and fading, Move to…, Settings → Properties including rename, type change and delete flows.
**Exit:** all VIEW, DROP and PROP IDs tested; drag E2E passes; drop behavior matches the mocks. JSON export/import works. **The owner uses the macOS app daily for two weeks before Phase 4 starts.** **State (2026-09-27): code complete and `phase:exit` passes; the two weeks of daily use started 2026-09-27; the owner confirmed drop behavior matches the mocks on 2026-09-29. See [progress.md](progress.md).**

## Phase 4 — Sync on: the Mac and the browser

The order of Phases 4–5 is ADR 136's, of Phases 6–8 ADR 199's. Enable sync: the relay as a per-device setting (OQ-24, its ADR first), onboarding ([UI-23]), the sync part of Settings (this device's name, the recovery phrase, the relay, and sync status; no device list, ADR 091). The relay runs on the VPS behind its Cloudflare tunnel (ADR 135, done). The web build is served by Cloudflare Pages at `app.<domain>` ([SYNC-14]), with the PWA basics ([UI-39], [UI-40]). The data guards in `docs/backlog.md` come before the first synced write; conflict and reparent-race integration tests. CI stays manual, no part of the exit (ADR 155).
**Exit:** the Mac app and the browser converge under a scripted chaos test (random offline periods, concurrent edits; ADR 156: the web app in WebKit stands in for the Mac app, which gets a check by hand); sync survives 10+ minutes idle ([SYNC-12], checked by hand). **Result (2026-10-22): passed.** `phase:exit` and `test:chaos` pass on a7ee6bb; the owner checked the Mac app and the web app, each taken offline while both edited, and the web → Mac idle sync by hand, on build 2b0fb64.

## Phase 5 — iPhone

The phone's screens, input and lifecycle ([UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91]; ADR 172–175); the storage-pressure check deferred from G3. From the 2026-10-20 review (ADR 170 decision 2): R-210 the phone's spec first, then R-204 (the shell, sizes, a phone test project), R-205–R-208 (touch: presses, long-press, selecting several, focus inside the tap), R-209 (key-, hover- and double-click-only paths, small targets) and R-211 (the page's lifecycle, storage and export on the phone).
**The storage-pressure check** (the owner, 2026-10-31): iOS may delete a web app's data when the phone runs very low on space (ADR 016); filling a phone to make it do so isn't practical, so the check is of the outcomes. (1) The installed app's data is protected (Settings → Data, *Protect it*, [UI-40]): **passed 2026-10-31**, iOS granted it on asking. (2) A simulated eviction: with sync on, one edit online and one in airplane mode, the app deleted and added again, *Join* with the phrase: everything back but the airplane-mode edit (the owner's iPhone): **passed 2026-11-04**. (3) A write refused for lack of space shows [UI-73]'s storage banner and loses nothing silently: **automated 2026-11-01** (`storage-faults.spec.ts`: Chromium's quota shrunk under the database, so the write really fails, rather than the dev hook's fault; what was saved before stays, and after a reload with room the app saves again). Whether iOS honours the protection under real pressure is Apple's, and accepted untested.
**Exit:** daily use on the owner's Mac, browser and iPhone for a rolling week (any 7 days in a row, across builds: ADR 202), without data loss; the phone project's tests pass (ADR 174); and the checks by hand on the owner's iPhone, in the installed app (ADR 174 decision 5): the soft keyboard opens on every field a control focuses (R-208); a long-press menu acts on the row pressed (R-206); *Join*'s scanner reads *Add a device*'s code (ADR 171); the data is there after a force-quit and after a week away; a Safari tab and the installed app keep separate data, and Settings → Data says so (Q97); views open within the phone's budget (Q100, set from the owner's measurement); *Export* (and *Export first*) opens the share sheet, and *Save to Files* writes the file, on the owner's real account, not a small one: iOS may refuse a share the long export's read outlasts, and then it downloads ([UI-91], D95). Android is not planned. **Result (2026-11-13): recorded by the owner.** `phase:exit` passes on 15fab82; the checks by hand were done 2026-11-04. The rolling week of daily use was still under way and goes on as Phase 6's own week of use (the owner, 2026-11-13: the two weeks merged).

## Phase 6 — Times of day, recurrence and notifications (ADR 199)

The rest of ADR 035 (times on dates, `now` and hours in filters, time-aware overdue, a time in the pickers), then recurrence ([spec/data-model.md](spec/data-model.md)), then local notifications ([spec/ui.md](spec/ui.md)): real in the Mac app; in the web app, absent with a clear word, nothing else affected. Designed in full, the engine and the UI, critiqued and accepted by the owner before it is built. Delivered to the owner's devices at the end of each unit, once reviewed and a full run passed, the risky units soaked first (ADR 202). The first operation that writes `task.recurrence` classifies the column again in `tests/integration/json-columns.test.ts` (§4 rule 2, review F2 of 8e46d91).
**Exit** (ADR 200's build order, unit 10; R-447 of the 2026-11-13 review): every Phase 6 spec ID tested or marked manual (`phase:exit`); the chaos test with recurring tasks completed offline on several devices converges (one live task, one copy per occurrence completed); on the owner's Mac a reminder at a do time with the app quit, its click, the morning summary (passed 2026-11-13, recorded in `docs/progress.md` at 15fab82), and a fixed time set in another zone; the minute and mass completion within their bars at 10,000 tasks (`perf:sweep`, at a low load); a full run passed on the last commit deployed; the owner's daily use with repeats on the Mac, the browser and the iPhone for a rolling week from 2026-11-13, without data loss (Phase 5's week merged into it). `spec:check`'s strictness follows `docs/status.json`: a phase's IDs count as due only once the status names it (R-447). **Result (2026-11-19): recorded by the owner** ("Record Phase 6 exit"), the rolling week ended a day early by the owner's choice after six days on the Mac and the iPhone without data loss; `phase:exit` and a full run pass on e10d3ba (the deployed code, d410e9b's); the chaos test and `perf:sweep` passed before (`docs/progress.md`).

## Phase 7 — A native iOS and iPadOS build (ADR 199)

The existing code wrapped as a native app for the iPhone and the iPad, bringing notifications there. Xcode is installed (the owner, 2026-11-13); the first ADR decides the rest from the 2026-11-13 review's readiness list and Q125–Q132 (the program and TestFlight, the PWA's place, the Keychain, the scanner, storage's spike).

**Exit** (ADR 207 decision 10, as the owner chose for Q137, 2026-11-25): the native app the owner's daily app on the iPhone for a rolling week without data loss, with reminders, its record in ADR 207's *As built*; on the iPad, the hand checks in `docs/runbooks.md` run once on a current build and recorded there (no week of daily use: the owner has none on the iPad); every Phase 7 spec ID tested or marked manual (`phase:exit`); a full run passed on the last commit deployed. The App Store listing is decided after it (ADR 207 decision 10).

## Phase 8 — The agent (Hermes, and any MCP client: ADR 196; Phase 8 since ADR 199)

Build `apps/agent` with its MCP tools, audit log and systemd unit, running as a dedicated user (ADR 196: one program for any MCP client on its machine, a service per machine reached over localhost HTTP, each installation its own `agent:` label; built beside the owner's Phase 5 week, deployed and joined to the real account only after it) ([spec/agent-api.md](spec/agent-api.md), [SYNC-09], [SYNC-13]). The synced home time zone (ADR 035 decision 3, ADR 128, [DATA-42]): the agent works out "today" in it; times of day, fixed due and deadline times and `now` (ADR 035's other decisions) come later. Before its code (the owner, 2026-11-26): limits per agent designed in from the start (B-223), undoing an agent's session (B-228), links between a task and another tool's note (B-227), and whether the Claude app on the iPhone reaches the VPS's agent (B-222), in Phase 8's first ADRs.
**Exit:** the Mac, the phone and the agent converge under the chaos test. Hermes, and Claude Code on the Mac (ADR 196), can run `run_view` on Today's id (ADR 129), `create_task` and `move_task` end to end.

## Quality gates

- **Unit tests (Vitest)** for `filter`: parser, formatter, compiler, inverter, with property tests (fast-check) for round-trip and for compile-then-execute against the fixture DB. For `core`: mutations, hierarchy, cycle repair, drop rules, commands, undo.
- **Integration tests:** two in-memory replicas syncing: concurrent edits, reparent races, property renames.
- **E2E (Playwright, web build):** core flows in **keyboard-only mode** (a helper fails the test if the mouse is used), plus drag and drop.
- **Visual regression:** Playwright screenshots of Histoire stories in light and dark. Snapshot updates go in a separate commit with a `visual-change: <what and why>` line.
- **Performance budget:** 10,000 tasks, depth 8. Opening a view under [UI-36]'s budget (300 ms since 2026-11-14; 150 ms from ADR 051, 100 ms before); typing into the filter box re-queries < 50 ms on an M-series Mac. The budget tests (`tests/perf`: `npm run test:perf` in Node, `npm run perf:browser` on Evolu in the browsers, ADR 178) enforce it on Apple Silicon, alone, in the full run only (ADR 051). **Deviation:** it runs locally, not in CI, because Linux CI runners aren't comparable with an M-series baseline; revisit with a macOS runner in Phase 2.
- **Static checks:** `tsc --noEmit` strict, eslint (with the dependency rules), dependency-cruiser, stylelint (no raw colors), `npm run spec:check`, `npm run docs:check`.
- **`npm run verify`** runs all of the above and is the single definition of done.

## Enforcement

- **Visual snapshots:** `npm run visual` compares every Histoire story variant (each in light and dark) with `tests/visual/__snapshots__` (recorded on macOS; skipped on Linux CI). Updating them needs a `visual-change: <what and why>` commit line, checked by the `commit-msg` hook and on CI.
- **Git (lefthook):** pre-commit runs typecheck, lint, stylelint, `arch:check`, the spec ID checks (`spec:check --no-diff`) and `docs:check`. `commit-msg` runs the diff rule as an error against the commit's own message: spec and code (`packages/*`, `apps/*`, the Tauri shell) change together, or a `no-spec-change:` line says why (ADR 046, Q21). `pre-push` refuses a push of product code without a recorded review of exactly that diff (ADR 047). Tests run in two tiers, `verify:fast` before a commit and `verify:commit` after it (ADR 042, ADR 048).
- **Claude Code:** a `Stop` hook in `.claude/settings.json` runs `spec:check` and `docs:check` when the agent finishes a turn; failures are fed back to the agent.
- **CI (GitHub Actions):** `npm run verify` on every push, with the diff rule enforced per commit, each against its own message (Q21), so a waiver covers only its own commit. **Deviation (2026-09-29, the owner's call):** manual only (`workflow_dispatch`), past Phase 4 (ADR 155), while the repo is a private backup that nobody else pulls: `npm run verify` runs locally before any change is called done, and each run costs about 15 minutes of GitHub's free allowance. Before switching it on, fix the E2E tests that assume macOS. macOS Tauri build on tags from Phase 2, Linux agent build from Phase 8 (ADR 199), web/PWA build from Phase 5. No Windows or Android jobs.
