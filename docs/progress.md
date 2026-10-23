# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-23, the end of the fifty-fifth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass is done ([UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91]; ADR 172–175); the guards before any screen are built (the size rule, the phone project, the touch-path test, the 44px and 16px checks); the owner's iPhone bugs (a), (b) fixed and pushed. |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D56; next D57); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's own checks.

**Done in the fifty-fourth and fifty-fifth sessions:** speed at 10,000 tasks (ADR 177–179, 181–183; B-47–B-49, B-52 profiled and reported to Evolu as https://github.com/evoluhq/evolu/issues/756, B-57): Chromium, a view 0.07–0.17 s, the first row at start 0.40 s, a completion 0.17 s to the list; the import about 15 s behind its dialog ("Importing N tasks…", a note, a turning ring, [EXP-10]). The owner's iPhone retest (2026-10-23): "fast enough"; possibly B-62, B-63, not confirmed. The owner: times under ~500 ms aren't worth chasing (B-59 parked; D53, D54). The scoped review of 415393b (R-248–R-252) fixed: an import refuses a held row or setting off its id formula (D55, B-61). B-43: the reading set budgeted as a whole, `docs/owners.md` and `docs/runbooks.md` reference (ADR 134 decision 9). ADR 176's spec IDs written ([UI-93], [CMD-53]; D56).

## Next

1. **ADR 176, the build** (erase this device's data; spec [UI-93], [CMD-53]): Evolu's `deleteDatabase` is still `todo()` in 8.23.2 (its web driver can unlink its own file, but only inside its worker), so the storage package deletes the closed database's directory (`.<name>` in the origin-private file system) itself, after every window has let go of it, with a test in both browsers that the files are gone; all or nothing (D56). Stop and ask the owner if that can't be done safely in WebKit, Chromium and the Mac app's webview.
2. **B-58** (the owner said yes to a type-ahead): letters typed for a field a queued key opens go into that field once it opens, instead of being dropped ([CMD-28]): spec first.
3. **The phone's shell and screens** (ADR 172; OQ-26 before the sheet; ADR 175's measurement before the lifecycle), with **a text-size setting** (the owner, 2026-10-23: Settings → General, "aA", four steps scaling the `--type-*` scale and the row tokens; per device; larger defaults on every device, the phone's titles about 17px; maybe the iPhone's own text size): a proposed ADR and spec IDs first.
4. **When Evolu fixes #756:** upgrade (`infra/relay/README.md`) and measure the import again (B-52).

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing anything else (a commit on top makes the record refuse); fix, re-review; push. The full run after a unit's review, about every 6 units, never beside a review. Group small findings that share files or a theme.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D56; new this session: D55, an import refuses rather than re-ids; D56, an erase is all or nothing; D38 changes Q91's "one width" to two tokens and a pointer test, so an iPhone sideways is a phone; D39: Q103 is *Move to…*; D40: Settings → Data's new words), ADR 172–175, ADR 161–169 and ADR 052's 2026-10-22 amendment, ADR 133 decision 5. To decide: B-36 (`command-id-list`'s four exceptions); B-39 (`group.create` has no caller)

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
