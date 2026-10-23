# 156. The chaos tests, and the idle check by hand

- Status: **accepted (by owner, 2026-10-20, in conversation)**
- Date: 2026-10-20
- Amends: `docs/phases.md` (Phase 4's exit); B-24

## Context

Phase 4's exit asks that the Mac app and the browser converge under a scripted chaos test (random offline periods, concurrent edits), and that sync survive 10+ minutes idle ([SYNC-12]). Automation can't drive the Mac app: no WebDriver serves macOS's webview (tauri-driver supports Linux and Windows), and there is no Xcode here. The two-replica tests in `tests/sync/` drive one race each; nothing mixes them at random. The full run has grown from 3.8 to 10.1 minutes this month, and the owner wants it no longer than it must be.

Cloudflare drops a WebSocket idle for about 100 s; Evolu reconnects by itself (exponential backoff to 30 s), and the relay pings. The owner left the Mac app and the web app open overnight (2026-10-19 to 2026-10-20, through `sync.cinnabar.app`); tasks added on the Mac in the morning appeared in the web app almost at once.

## Decision

1. **A chaos test on core** (`tests/chaos/replicas.test.ts`): three devices of one account on Evolu replicas, through the in-process test relay (`tests/sync/relay.ts`), each going offline and online at random and making random edits through core's operations (create, rename, move, complete, reopen, dates, tags, values, delete, restore, delete forever, undo). Then, all online and each repaired on its own: the same rows on every device, one acyclic tree, no live task under a deleted parent, and a second repair writes nothing. The edits come from a seed, so a failure repeats.
   - **Short in the full run:** two fixed seeds, about 12 s, beside the Evolu tests (`npm run test:evolu`); not in `verify:fast`.
   - **Long by hand:** `npm run test:chaos` runs twelve fixed seeds and one new one, its seed in the test's name.
   - **A failing seed is a bug**, fixed like any other, never a flaky test.
2. **A chaos test in the browsers** (in `tests/chaos/`), by hand only, in `npm run test:chaos`: the built web app in a WebKit page, standing in for the Mac app (the engine of its webview), and in a Chromium page, one account, syncing through the in-process test relay. Each page reaches the relay through a proxy the test cuts and restores at random, so the app sees its connection drop and reconnects as it would offline; meanwhile keys edit the list on both. Then both hold the same data. Run on the Mac (the VPS is about five times slower) at a phase exit, before and after an Evolu upgrade, and after a change to the sync code; `docs/runbooks.md` lists these.
3. **The Mac app itself** gets a short check by hand at the phase exit: the Mac app and the web app open, each taken offline a few times while both edit, then the same tasks on both.
4. **No automated idle test.** The overnight observation is [SYNC-12]'s manual check through the real tunnel (the Mac to the web app, 2026-10-20); the other direction is checked by hand once before Phase 4's exit. `infra/relay/README.md`'s *Upgrading Evolu* gains the same check, since an upgrade is when it can break.
5. **No resource budget for the browser now** (B-24): it was to sit beside the idle test. It moves to Phase 5, where an idle app's cost shows in the phone's battery.

## Where this lives

`tests/chaos/`; `tests/sync/harness.ts` (`replicas`, `offline`, `online`); `vitest.config.ts` (the `chaos` project); `package.json` (`test:evolu`, `test:chaos`); `docs/runbooks.md`; `infra/relay/README.md`; `docs/backlog.md` (B-24).

## Sync impact

None: tests only.

## Consequences

The full run gains about 12 s. The browser test proves the web app's reconnection and convergence in both engines, but not the Mac app's Keychain or its webview's own networking: the check by hand covers those.

## Revisit if

A sync bug reaches the owner that the long run would have caught, or the core chaos test grows past 30 s.
