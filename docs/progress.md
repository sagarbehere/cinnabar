# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-20, end of the forty-sixth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done; Phase 3's exit recorded 2026-10-20 (`docs/status.json` = `{"phase": 4}`). |
| **4 — sync on: the Mac app and the browser** | **Exit in progress:** fixing the 2026-10-20 architecture review's findings, all before the exit (the owner). **30 of 79 done**; 49 open. |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. R-204–R-211 are Phase 5's first work (Q101). |

**Working under the owner's delegation** (2026-10-20): "Proceed on your own until the architecture review items are addressed; go with your recommendations, log them for me to review later." Each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`, Q68–Q90, Q97) doesn't settle goes to `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D7 so far); an ADR written under it says "accepted (by owner's delegation, 2026-10-20)". Still stop for anything destructive or outward-facing (a deploy), and for the owner's own checks.

**Done in the forty-sixth session** (details in `git log`, each finding's Status line, ADR 160, D6–D7): R-142, R-181, R-203, R-163 (B-14), R-195, R-191, R-192, R-193, R-197, R-198, R-200, R-201, R-202, and a build break the first full run found (`tests/integration/vite-config.test.ts`). Full runs passed on 617b6a5 and f4ada91. The owner: **group small findings that share files or a theme into one unit.**

## Next: the review's order of work (section 4)

1. **First:** `git stash pop` (Mac only; `scripts unit WIP`; it touches `signatures.ts`, `arch.test.ts`, `spec-check.ts`, changed since: resolve). In it: R-166 done (`isAncestor`, `revExists` in `scripts/lib/git.ts`; `testKey`, `resultsFromFile` in `runlog.ts`; two signatures), R-168 done (`DOCS_CHECKS`, `SPEC_STEPS`). R-169 decided, not written: no bare-`catch` signature (all 11 `catch {` are reasoned tolerant parses; 11 exceptions would mean the rule is wrong, §7); widen `catch-to-fallback` to `scripts/`; comment `record.ts:25`; log as **D8**. Then R-170, R-165 (`verify-commit.ts` first), then R-164 + R-167 + R-199. With them, note F1 of 8ff3b40's review: the chaos test's per-kind check misses a rare kind (weight 1, under 3 runs a seed): sum the tallies over the seeds.
2. **Then step 4's rest:** R-194 (Q86: one full run with coverage recording off, read through R-191's step times; trace the seed, B-09), R-196 (Q87: the real `createRelay` for tests, its version held to `infra/relay`'s).
3. **Steps 5–7** as section 4 lists them, grouped; then R-212, R-154, R-157, R-159, R-205's `pointercancel` fix, Q97's Settings → Data line.
4. When every Phase 4 finding is done: the Mac app check by hand (ADR 156 decision 3), the web → Mac idle check, `npm run test:chaos`, `phase:exit`, `docs/status.json` → 5.
5. Run `npm run verify:commit` early next session (about six units since f4ada91, R-200's change to how test tasks are made among them).

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing fixes; fix, re-review; push. The full run (`verify:commit`) only after a unit's review and fixes, about every 6 units (at once for a risky one: start-up, sync, storage, the queue, behaviour only end-to-end tests cover), never beside a review: the guard blocks every test run while it goes.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D7).
- At the exit: the Mac app's chaos check by hand and the web → Mac idle check (ADR 156). For Q97: on the iPhone, make an account in a Safari tab, add to Home Screen, and see whether the installed app opens it.

## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28, B-29, B-31) when their code is touched; B-31 (the banner for any Evolu error) before the exit.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`. Setup records in the owner's Mycelium wiki (`vps-development-environment`, `cinnabar-sync-relay`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/process.md`).
- **The web app:** deployed by the owner from the Mac (`docs/process.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** `infra/relay/README.md`'s procedure (ADR 153), its idle check last (ADR 156); `deploy:web --relay` warns on a protocol mismatch; `npm run test:chaos` before and after.

Things to watch in daily use: `docs/archive/progress-2026-10.md`.
