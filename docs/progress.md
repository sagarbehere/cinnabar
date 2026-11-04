# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-04, the eighty-first session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Building done; the reviews' findings done but R-324 (Phase 6); the owner's week of daily use is the exit (`docs/phases.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D104); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the eighty-first session** (`git log`): ADR 192 (a completed task stays 2 s, ticked; the phone's toast 2 s); B-118 (a tap outside the phone's + sheet only closes it); ADR 193 (the phone's view header: one bar and a date line, no pill); a virtual list shown again redraws at its scroll (fc8407d); a FLAKY test's wait (d911c6f).

## Next

1. **A small unit:** review notes F1 of 7e0e017 (a unit test that `?linger=` sets a completion's stay), F2 and F3 of fc8407d (the virtualizer's offset ignored while hidden, at `observeElementOffset`; the header's date and count as two fields, not split at " · "), and `createAppState`'s unused `max-lines-per-function` exception.
   Then **a scoped review** (due: well past 6 product commits since b2d072b, ADR 170) with `npm run perf:sweep` (ADR 186).
2. **Phase 6's start:** R-324 (Q118), Q113's words to core, B-19.
- `caffeinate -dims` in the background at a session's start. B-106 is a watch item for the owner's week.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **Try on the iPhone** (deploy the web app first): **ADR 193** (the view's header: "‹", the name and the date line; the first task near the top; a long name cut short); **B-118** (open +, then tap a task: only the sheet closes); **ADR 192** (complete a task by its checkbox and by a swipe: it stays ticked about 2 s, the toast goes about then; X X X on the iPad's keyboard runs down the list); **B-116** (a list scrolled, then the views screen and back: where it was); **B-114, a finger's drag** (Playwright only approximates iOS touch: the list of checks in `git show b6bb2ac7`'s message): hold half a second to lift, move to drag and nest, the edge scroll, let go still for the menu, *Select* mode, a long drag. Also B-107's tap outside a menu, B-108's forward swipe, B-110's dot, B-111's wrapping sheet, B-112's notes chip, B-113 (notes typed, then a swipe back: kept). And the relay's next update with `npm run deploy:relay` (B-105, untried on the server).
- **The bulk-write question** (`docs/reviews/2026-11-03-b102-evolu-question.md`) waits for the owner's yes (Evolu 8.26.0 deployed 2026-11-03).
- **Then the owner's week** (Phase 5's exit): on the iPhone, erase the example tasks and join the real account. The README's idle check (two devices idle 10 minutes, then an edit on each).
- **The storage-pressure check's (2)** (`docs/phases.md`): on the iPhone with sync on, one edit online and one in airplane mode, the app deleted and added again, *Join*: all back but the airplane-mode edit. (1) and (3) are done.
- **The iPhone:** F1 and the slider (I3) confirmed (2026-11-01); left: the iPad (Safari): K1 and W2 confirmed (2026-11-01), W1 to confirm again (1100px, 72nd session), W3 and the finger sizes; D96's choices on the iPad held in the hand (does a double tap open a task? is a swipe missed? *Select*, the bar in the list's column and *Done* in the header; does the + alone raise the keyboard?) and with a trackpad attached (does the app take it as a mouse, as `arrangement.ts` says, or keep the finger's meanings, as [UI-96] says?); *Export* opening the share sheet on the real account ([UI-91], phases.md); ADR 187 (the + on the iPad, the made task shown on the iPhone) and ADR 188 (⇧← ⇧→, the "⋯"); auto-protect ([UI-40]) (`docs/reviews/2026-10-31-iphone-check.md`).

## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup: the owner's Mycelium wiki.
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/runbooks.md`).
- **The web app:** deployed by the owner from the Mac (`docs/runbooks.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".

Things to watch: `docs/archive/progress-2026-10.md`.
