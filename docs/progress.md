# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-26, the end of the sixty-second session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass is done ([UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91]; ADR 172–175, 184); the guards before any screen are built; the shell's S1a, S1b, the phone's sizes, ADR 184's text size, [UI-88]'s sheets and safe areas, Settings as screens ([UI-87]), the quick-add sheet ([UI-25]), the long-press menus ([UI-83], [UI-26]), [UI-86]'s key glyphs and a task's screen's press areas (B-70) are built. |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D78; next D79); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's own checks.

**Done in the sixty-second session:** [UI-86] (D78, ADR 173 and 165 amended): no key glyphs after a touch or pen, back with a key a keyboard sends (not typing in a field), Help keeps its keys; gated at the formatters (`glyphsAfter`, `input-mode.ts`). B-70's task screen: every control a finger's press (`.field-value`, `.press-around`). The scoped review of 2d127b5..c119138 (`docs/reviews/2026-10-26-scoped-review-2.md`, R-281–R-286, all fixed): one gated key formatter (`keyOfFor`, `useKeyGlyphs`), `.text-button`, focus by refs, `followShown`. Tests' countdown waits: `pastCountdown`. The full run passed on 5cb1bbf.

## Next

1. **The rest of ADR 172–173**, two units for the list screen: (a) [UI-24]'s "⋯" (Edit view…, Quick filter, Undo, Redo, the view's commands; *Select* comes with (b)) and the list's press areas (B-70's last screen, measured: the header's buttons, each row's chevron and checkbox, Chip's row `.tag` onto `.text-button`); (b) the selection mode ([UI-85], ADR 173 decisions 1 and 4): a tap on a row opens the task's screen, *Select* enters the mode, where a tap selects, and its bar. Then [UI-86]'s second half (a `title=`-only meaning shown as text a touch reaches); ADR 175's measurement on the owner's iPhone before the lifecycle.
2. **Touch on the iPad** (OQ-27, answered by the owner 2026-10-26): the touch sizes and long-press follow `pointer: coarse` in either arrangement (ADR 172 amended), checked on the owner's iPad.
3. **A whole-repo review in the middle of Phase 5** (`docs/reviews/prompt.md`, as at a phase exit), once ADR 172's remaining screens are built: the owner, 2026-10-26, so the phase exit doesn't meet all of Phase 5's broad findings at once (Phase 4's exit found 87).
4. **When Evolu fixes #756:** upgrade (`infra/relay/README.md`) and measure the import again (B-52). B-21: *Join and replace* can delete the replaced database with `eraseAccount`'s steps (D66).

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing anything else (a commit on top makes the record refuse); fix, re-review; push. The full run after a unit's review, about every 6 units, never beside a review. Group small findings that share files or a theme.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (new since D72: D73–D78), ADR 172–175, ADR 161–169 and ADR 052's 2026-10-22 amendment, ADR 133 decision 5. To try: *Erase this device's data* once in `npx tauri dev` (its own throwaway account), the one build not checked end to end. To delete by hand: `~/Library/WebKit/org.webkit.Playwright/WebsiteData/Default/YN_PnwS_EGUnmDT-I_cIMyQFfbBwMogtlCuO8htkgwA` (a probe's leftover). To decide: B-36 (`command-id-list`'s four exceptions); B-39 (`group.create` has no caller)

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
