# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-30, the sixty-fourth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass is done ([UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91]; ADR 172–175, 184); the guards before any screen are built; the shell's S1a, S1b, the phone's sizes, ADR 184's text size, [UI-88]'s sheets and safe areas, Settings as screens ([UI-87]), the quick-add sheet ([UI-25]), the long-press menus ([UI-83], [UI-26]), [UI-86]'s key glyphs, a task's screen's and a view's list's press areas (B-70, closed) a view's screen's "⋯" ([UI-24], D79), the selection mode ([UI-85], D80–D82), swipes ([UI-26]) and [UI-86]'s second half (R-209's tooltip-only meanings) are built. |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D82; next D83); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's own checks.

**Done in the sixty-fourth session:** the scoped review's R-287–R-295 and review N1 of cec67ef (D81, D82: `selectIn`'s rule in the mode, core's one undo count with a `changed` listener, `reopensAll`/`completeVerb`, `Target.endsMode`, the inert checkbox, `menuSurface`); swipes (`swipe.ts`, `row-press.ts`, `SWIPE_FRACTION`, `SWIPE_CLICK_MS`; the phone's press no longer drags); [UI-86]'s second half; ADR 175's measurement on the owner's iPhone (`visibilitychange` hidden always comes first). Lesson for the visual tests: `npx playwright test -c playwright.visual.config.ts` alone compares a stale story build; `npm run visual` rebuilds.

## Next

The owner's plan (2026-10-30): finish Phase 5's building, run the reviews and fix their findings; then the owner's week of daily use (the exit, `docs/phases.md`). In order:
1. **The lifecycle** ([UI-90], ADR 175, R-211; no test yet): measured (ADR 175's 2026-10-30 section); build it on `visibilitychange` hidden, `pagehide` as a second chance.
2. **Touch on the iPad** (OQ-27): sizes and long-press follow `pointer: coarse` in either arrangement; checked on the owner's iPad.
3. **The storage-pressure check** deferred from G3.
4. **The mid-Phase 5 whole-repo review** (`docs/reviews/prompt.md`, as at an exit; the owner, 2026-10-26), then its findings by ADR 170's severities; it closes R-204–R-211's status lines that are done (R-205, R-207, R-210 look so; R-209's tooltip part is done).
- When Evolu fixes #756: upgrade (`infra/relay/README.md`), measure the import again (B-52).

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing anything else (a commit on top makes the record refuse); fix, re-review; push. The full run after a unit's review, about every 6 units, never beside a review. Group small findings that share files or a theme.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (new since D72: D73–D82). To decide: whether the reviewer's checklist should ask for an old and a new snapshot side by side whenever a baseline is re-recorded (a re-recording hid a bug this session, review F1 of 3b156c1; rule 11), ADR 172–175, ADR 161–169 and ADR 052's 2026-10-22 amendment, ADR 133 decision 5. To try: *Erase this device's data* once in `npx tauri dev` (its own throwaway account), the one build not checked end to end. To delete by hand: `~/Library/WebKit/org.webkit.Playwright/WebsiteData/Default/YN_PnwS_EGUnmDT-I_cIMyQFfbBwMogtlCuO8htkgwA` (a probe's leftover). To decide: B-36 (`command-id-list`'s four exceptions); B-39 (`group.create` has no caller)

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
