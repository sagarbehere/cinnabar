# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-21, end of the forty-eighth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done; Phase 3's exit recorded 2026-10-20 (`docs/status.json` = `{"phase": 4}`). |
| **4 — sync on: the Mac app and the browser** | **Exit in progress:** fixing the 2026-10-20 architecture review's findings, all before the exit (the owner). **51 of 79 done**; of the 28 open, R-204–R-211 are Phase 5's first work (Q101), so 20 remain for the exit. |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): proceed on your own until the Phase 4 findings are done; take your recommendations; log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D19 so far; next D20); an ADR written under it says "accepted (by owner's delegation, 2026-10-20)". Still stop for anything destructive or outward-facing (a deploy), and for the owner's own checks.

**Done in the forty-eighth session** (each finding's Status line, D13–D19, ADR 163–165): B-33 (each test run owns its temporary folder, empty at its end; a killed run's folder cleared by the next; `tempDir`/`testDir`/`fileDir`; workbox's temp; ADR 163); R-137, R-148 (every control names its command; `CommandSwitch`; `ControlRun.tasks`; ADR 164); R-139, R-140, R-160; R-161 (typed picks, `PickOf`); R-132 (hints by declared key; the screens' × run `detail.close`; ADR 165); R-158 (`ViewLayout`, `DropRulesEditor`; `.segmented`, `.add-button`); R-133, R-135 (the readers' words, Q71); R-134. Baseline 29 → 26 violations, 621 → 553 lines over. Full runs passed on 35645af, 36cd9d7, 932deb0 (the last product commit).

## Next: the review's order of work (section 4)

1. **Step 6, grouped:** R-131 with R-149 (the inherited fields: one `inheritedFieldNames`, `isInheritableField` refusing `toString`), then R-130 (filter's `parseNumber` for the codec, Q70), then R-150, R-151, R-143, R-155. With the first unit: review F1 of 932deb0 (`ChromeDeps.viewCommands` typed `readonly CommandId[]` as in `menus.ts`).
2. **Step 7:** ★ R-186 with R-185 (one docs unit), then R-175–R-180, R-182–R-184, R-187–R-190; then R-212, R-154, R-157, R-159, R-205's `pointercancel` fix, Q97's Settings → Data line.
3. When every Phase 4 finding is done: the Mac app check by hand (ADR 156 decision 3), the web → Mac idle check, `npm run test:chaos`, `phase:exit`, `docs/status.json` → 5.
4. **On the VPS, next time it is used:** `git pull && npm ci` (the root's `postinstall` now installs `infra/relay`), then a full run: nothing ran on Linux this session, and WebKit there is where a key-platform mistake (R-138) would show first.

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing fixes; fix, re-review; push. The full run (`verify:commit`) only after a unit's review and fixes, about every 6 units (at once for a risky one), never beside a review. The owner: group small findings that share files or a theme into one unit.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D19), ADR 161–165. To decide: B-36 (`command-id-list`'s four exceptions: a proposed change to the rule).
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
