# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-07, the eighty-third session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Building, reviews and every check by hand done (the last, 2026-11-04). **The owner's week of daily use started 2026-11-04**: it is the exit (`docs/phases.md`). |
| **6 — the agent** | **Decided, not started** (ADR 196, accepted 2026-11-04): one `apps/agent` for any MCP client (Hermes on the VPS, Claude Code and Claude desktop on the Mac). **Don't start building until the owner says so.** |
| 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D104); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the eighty-third session** (`git log`): docs matched to the app (cf06b37); Help names properties by key (fa54d11); ADR 198, value boxes suggest tags and options ([UI-97]; B-120 for the rest). The website: repo `cinnabar-website`. Last full run: 6b7c787.

## Next

1. **The scoped review is due** (6 product commits since 2026-11-04's): `npm run perf:sweep` alone, then `docs/reviews/prompt.md`'s "Scoped review".
2. **During the owner's week:** fix what the owner finds (deploy fixes as usual); watch **Evolu #777** (B-102, the bulk-write question, posted 2026-11-04) and measure what the maintainer asks. #774 is closed.
3. **Phase 6, when the owner says go** (ADR 196; spec `docs/spec/agent-api.md`, [SYNC-09], [SYNC-13], [DATA-42]). In order:
   - **Spec first,** per ADR 196: [AGENT-01] (clients reach the machine's service over localhost HTTP), [AGENT-06] (each installation's label, `agent:<name>`), [SYNC-13] (any installation's files), a new [AGENT-NN] (one replica per machine, a service: launchd / systemd), [DATA-09]'s reserved `agent:` prefix; `AGENT_DEVICE` goes from `app-info.ts`.
   - **What the agent must share, moved to core first:** R-324 (Q118: the repair schedule and the serial queue, from `apps/app/src/changes.ts` and `runner.ts`; an ADR first), Q113 (drop rules as words: `ruleFromRow`, `ruleValueText` from `packages/ui/src/logic/editor.ts`), B-19 (`changedFields`, `rowEditOf`); [DATA-42]'s home time zone (a synced setting, Settings → General).
   - **Then `apps/agent`:** a replica plus an MCP server over localhost HTTP, the tools of [AGENT-03], the audit log ([AGENT-07], [SYNC-09]), `docs/generated/agent-tools.md` ([AGENT-08]), its README's Linux and Mac service installs (no owner names; the owner's in `docs/runbooks.md`).
   - **Kept apart from the week** (ADR 196 decision 6): built and tested on throwaway accounts and the test relay only; changes to code the owner's devices run are reviewed but **not deployed until the week ends**; the agent joins the real account only after it. Exit: the chaos test with the agent; Hermes and Claude Code run `run_view` (Today), `create_task`, `move_task` ([AGENT-09]).
- `caffeinate -dims` in the background at a session's start. B-106 is a watch item for the owner's week.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The week** (Phase 5's exit, started 2026-11-04): on the iPhone, erase the example tasks and *Join* the real account; daily use on the Mac, the browser and the iPhone, without data loss; the README's idle check (two devices idle 10 minutes, then an edit on each). Then record the exit (`npm run phase:exit`, `docs/status.json`).
- **The go for Phase 6** (above).
- **Deploy** the web app for fa54d11 and ADR 198 (`docs/runbooks.md`).
- **Everything else by hand is done** (2026-11-04): ADR 187, 188, 192–194; B-105, B-108, B-110–B-114, B-116, B-118; the storage-pressure check (all three), *Export* on the real account, the data after a force-quit; the iPad's W1, W3, finger sizes, auto-protect; D96 kept as built. B-119 left by the owner.

## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup: the owner's Mycelium wiki.
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/runbooks.md`).
- **The web app:** deployed by the owner from the Mac (`docs/runbooks.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app with an App Store exception (ADR 197), MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".

Things to watch: `docs/archive/progress-2026-10.md`.
