# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-31, the sixty-fifth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass is done ([UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91]; ADR 172–175, 184); the guards before any screen are built; the shell's S1a, S1b, the phone's sizes, ADR 184's text size, [UI-88]'s sheets and safe areas, Settings as screens ([UI-87]), the quick-add sheet ([UI-25]), the long-press menus ([UI-83], [UI-26]), [UI-86]'s key glyphs, a task's screen's and a view's list's press areas (B-70, closed) a view's screen's "⋯" ([UI-24], D79), the selection mode ([UI-85], D80–D82), swipes ([UI-26]) and [UI-86]'s second half (R-209's tooltip-only meanings) are built. |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D85; next D86); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's own checks.

**Done in the sixty-fifth session:** B-74 (the Mac app's erase and join hung: one set of Evolu deps per window); B-36 (`offeredOf`); B-39 (two undo steps, the owner's choice); the lifecycle [UI-90] (`page-life.ts`; drafts saved on hidden; kept text per window, D83–D85; reconnect waits on Evolu, B-76; a write cut off is lost, B-77); the scoped review R-296–R-302 (R-298, R-299 fixed); touch on the iPad (OQ-27). The full run on f227efd failed only `no-floating-promises` in `page-life.ts`, fixed in 1e6aabf (the owner: no second run needed).

## Next

The owner's plan (2026-10-30): finish Phase 5's building, run the reviews and fix their findings; then the owner's week of daily use (the exit, `docs/phases.md`). In order:
0–4. Done (the sixty-fifth session); the owner's checks of 3 and 4 are below.
5. **The scoped review's open findings** (`docs/reviews/2026-10-31-scoped-review.md`): R-296, R-300, R-301, R-302 minor, one batch, with B-78 (the iPad's fixed-size controls; its chips are a question for the owner); R-297 (`command-id-list`'s four exceptions again) is a rule change: put it to the owner (rule 11).
6. **The storage-pressure check** deferred from G3.
7. **The mid-Phase 5 whole-repo review** (`docs/reviews/prompt.md`, as at an exit; the owner, 2026-10-26), then its findings by ADR 170's severities; it closes R-204–R-211's status lines that are done (R-205, R-207, R-210 look so; R-209's tooltip part is done).
- When Evolu fixes #756: upgrade (`infra/relay/README.md`), measure the import again (B-52).

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing anything else (a commit on top makes the record refuse); fix, re-review; push. The full run after a unit's review, about every 6 units, never beside a review. Group small findings that share files or a theme.

## Waiting on the owner

- **Touch on the iPad** (OQ-27): in Safari or the installed app, rows, buttons and fields a finger's size in the desktop layout, upright and sideways, the iPad mini upright (744px) too; say if the desktop's layout feels too cramped (then an iPad arrangement of its own).

- **The lifecycle on the iPhone** ([UI-90], ADR 175; Playwright's WebKit can't keep data across a reload): in the installed app, type a new task's title in the quick-add sheet without adding it, switch to another app, swipe Cinnabar closed in the app switcher, reopen: the sheet should be open with the title. Also: edit a task's title on its screen, switch away and back: it is saved.


## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28, B-29) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup records in the owner's Mycelium wiki (`vps-development-environment`, `cinnabar-sync-relay`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/runbooks.md`).
- **The web app:** deployed by the owner from the Mac (`docs/runbooks.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** `infra/relay/README.md`'s procedure (ADR 153), its idle check last (ADR 156); `deploy:web --relay` warns on a protocol mismatch; `npm run test:chaos` before and after.

Things to watch: `docs/archive/progress-2026-10.md`.
