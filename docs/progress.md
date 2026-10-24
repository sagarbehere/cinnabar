# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-24, the end of the fifty-seventh session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass is done ([UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91]; ADR 172–175, 184); the guards before any screen are built; the shell's S1a, S1b and the phone's sizes are built. |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D68; next D69); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's own checks.

**Done in the fifty-seventh session:** the third scoped review (R-253–R-258, all fixed; D65, D66). S1b: Back, its history entries counted from the state (`phone-history.ts`, `history.ts`, `app.back`, D67), a task's screen's "‹" and "⋯". The phone's sizes: rows 46px, 16px a level, titles 36px (a new step, ADR 111 amended), no field under 16px (D68). A regression the full run caught (every right-click menu closed, B-69). B-67–B-69 new.

## Next

0. A scoped review falls due after one more product commit (5 of 6 since `…-scoped-review-3.md`): run it when `test:report` says so.
1. **ADR 184's text size** ([UI-94], [CMD-54]): `TEXT_SIZE` (a local value, scope device, 13–24, 17 by default), `--title-scale` on the root multiplying the `--type-*` steps and `--row-h`, `--row-h-phone`, `--indent`, `--indent-phone` (not `--row-check`, D69), rounded to whole pixels (register the lengths with `@property … <length>`, since `TaskList` reads `--row-h` and `--indent` as pixels); `startTextSize` beside `startTheme`, followed by other windows (`followDevice`); the three commands; Settings → General's row and a `TextSizePanel` (a native range input; its open state in `OVERLAYS`, so Esc and Back close it). Every visual snapshot changes once (17px by default); the phone's 16px field floor already holds at 13px.
2. **The rest of ADR 172** in units: dialogs as sheets and safe areas ([UI-88], the text size panel among them), Settings as screens ([UI-87]), the floating + and the quick-add sheet ([UI-25]; OQ-26: a tap places the caret, *Keep as text* in the summary line), long-press menus ([UI-83]) with B-67 (their Back), [UI-86]'s key glyphs hidden after a touch; ADR 175's measurement on the owner's iPhone before the lifecycle.
3. **When Evolu fixes #756:** upgrade (`infra/relay/README.md`) and measure the import again (B-52). B-21: *Join and replace* can delete the replaced database with `eraseAccount`'s steps (D66).

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing anything else (a commit on top makes the record refuse); fix, re-review; push. The full run after a unit's review, about every 6 units, never beside a review. Group small findings that share files or a theme.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D68; new this session: D65, an erase's message stays; D66, B-21; D67, Back's history entries; D68, the phone's sizes in the scale; the last session's D57–D64), ADR 172–175, ADR 161–169 and ADR 052's 2026-10-22 amendment, ADR 133 decision 5. To try: *Erase this device's data* once in `npx tauri dev` (its own throwaway account), the one build not checked end to end. To delete by hand: `~/Library/WebKit/org.webkit.Playwright/WebsiteData/Default/YN_PnwS_EGUnmDT-I_cIMyQFfbBwMogtlCuO8htkgwA` (a probe's leftover). To decide: B-36 (`command-id-list`'s four exceptions); B-39 (`group.create` has no caller)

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

Things to watch in daily use: `docs/archive/progress-2026-10.md`.
