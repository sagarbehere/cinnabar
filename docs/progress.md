# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-23, the end of the fifty-sixth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass is done ([UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91]; ADR 172–175, 184); the guards before any screen are built; the shell's first unit (the stack's base) is built. |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D68; next D69); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's own checks.

**Done in the fifty-sixth session:** ADR 176 built: *Erase this device's data*, all or nothing, under Evolu's own lock (D57–D60, D62). B-58: the type-ahead ([CMD-28], D63). ADR 184 accepted: text size, a number per device, 13–24px, 17px default, a slider behind *aA* in Settings ([UI-94], [CMD-54]). The phone's shell, unit S1a: the arrangement (`arrangement.ts`, two tokens), the stack's base (views ↔ a view's list, *Show views*), the task's screen as the side pane's (ADR 172 amended, D64). Two flaky relay-error tests fixed; B-64–B-66 new.

## Next

0. **A scoped review is due** (ADR 170: six product commits since `docs/reviews/2026-10-23-scoped-review-2.md`): `docs/reviews/prompt.md`'s "Scoped review", then its findings.
1. **The phone's shell, S1b:** history entries, so iOS's edge swipe and the browser's back close the innermost thing (ADR 172 decision 3, [UI-87]); a task's screen's own "‹" and "⋯" ([UI-84]).
2. **The phone's sizes** ([UI-24], [UI-32]): the title's phone size, `--row-h-phone`, `--indent-phone`; then **ADR 184's text size** (the scale, the slider panel, [UI-94], [CMD-54]).
3. **The rest of ADR 172** in units: dialogs as sheets and safe areas ([UI-88]), Settings as screens ([UI-87]), the floating + and the quick-add sheet ([UI-25]; OQ-26 answered: a tap places the caret, *Keep as text* in the summary line), long-press menus ([UI-83]); ADR 175's measurement on the owner's iPhone before the lifecycle.
4. **When Evolu fixes #756:** upgrade (`infra/relay/README.md`) and measure the import again (B-52). B-21: *Join and replace* can now delete the replaced database with `deleteDatabaseFiles`.

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing anything else (a commit on top makes the record refuse); fix, re-review; push. The full run after a unit's review, about every 6 units, never beside a review. Group small findings that share files or a theme.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D64; new this session: D57–D60 and D62, the erase; D63, the type-ahead; D64, ADR 172 as built; earlier: D55, an import refuses rather than re-ids; D56, an erase is all or nothing; D38 changes Q91's "one width" to two tokens and a pointer test, so an iPhone sideways is a phone; D39: Q103 is *Move to…*; D40: Settings → Data's new words), ADR 172–175, ADR 161–169 and ADR 052's 2026-10-22 amendment, ADR 133 decision 5. To try: *Erase this device's data* once in `npx tauri dev` (its own throwaway account), the one build not checked end to end. To delete by hand: `~/Library/WebKit/org.webkit.Playwright/WebsiteData/Default/YN_PnwS_EGUnmDT-I_cIMyQFfbBwMogtlCuO8htkgwA` (a probe's leftover). To decide: B-36 (`command-id-list`'s four exceptions); B-39 (`group.create` has no caller)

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
