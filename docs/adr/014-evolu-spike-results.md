# 014. Evolu spike results (Phase 0 gates G1–G6)

- Status: accepted (by owner, 2026-09-27); amended by ADR 049 (two-replica tests run on Evolu through a relay in the test process, not on the SQLite stand-in); amended by ADR 084 (G6: writes only changed columns; rows for inherited fields and multi-select options); amended by ADR 135 (decision 7: the relay under systemd)
- Date: 2026-09-27

## Context

ADR 004 chose Evolu for storage and sync, subject to six gates checked in a throwaway spike (`spikes/evolu`, see [phases.md](../phases.md)). ADR 016 re-scoped G3 from the iOS Simulator to an iPhone PWA. Versions tested: `@evolu/common` 8.11.0, `@evolu/web` 3.2.0, `@evolu/vue` 2.0.4, `@evolu/nodejs` 4.1.0, `@evolu/relay` 4.1.0, Tauri 2.12, Vue 3.5.43, Node 24.21.0, macOS 26.6.2 (WKWebView / Safari 26.6.2), iOS Safari on the owner's iPhone.

## Gate results

| Gate | Result | Evidence |
|---|---|---|
| **G1** Vue 3 + Evolu inside a Tauri macOS window | **Pass, with a workaround** | Production build (`tauri://localhost`, a secure context with OPFS). Live queries render, data persists across an offline relaunch, sync works. Evolu's SharedWorker never starts in WKWebView under `tauri://`; hiding `SharedWorker` so Evolu uses its one-tab polyfill fixes it. |
| **G2** Kysely recursive CTE + raw read-only WHERE fragment, live | **Pass** | `createQuery` with `withRecursive` (depth, root, path, cycle guard) and `kyselySql.raw(fragment)`. `subscribeQuery` re-runs on a deep insert and on a status change that removes rows. Verified in Node and in the webview. |
| **G3** iPhone PWA: persists across force-quit, restore works | **Pass** | Build served over HTTPS (Cloudflare quick tunnel), installed to the Home Screen. `navigator.storage.persist()` returned `true`. Data survived force-quit + relaunch in Airplane Mode. After deleting and re-adding the app, data came back from the relay. Node ↔ PWA round trip ≈ 1 s through the tunnel. |
| **G4** Relay on localhost, two instances sync | **Pass** | `@evolu/relay` run as a plain Node process (`evolu-relay` bin), no Docker. Two replicas converged, including edits made while offline. |
| **G5** Headless Node replica syncs both ways with the app | **Pass** | Node replica (better-sqlite3) ↔ Tauri app: ping/pong round trip ≈ 1.2 s locally. Same mnemonic. |
| **G6** Per-property merge | **Decided: separate table** | Concurrent offline edits to two different properties of one task: with a `props` JSON column one edit was **lost** (whole-column last-writer-wins); with one row per property both survived. |

## Decision

1. **Use Evolu** (ADR 004 can be accepted). The fallback sync design is not needed.
2. **Custom property values live in a `task_prop` table**, one row per (task, property). The row id is derived deterministically from `(task_id, property_id)` (`createIdFromString`), so concurrent writes of the same property on two devices hit one row and resolve last-writer-wins, and rows reference the property's stable **id**, not its key, so renaming a key rewrites no stored values.
3. **Always pass `transports` explicitly.** Omitting it makes Evolu sync to its public test relay (`wss://free.evoluhq.com`). Local-only mode passes `[]`.
4. **Desktop (Tauri) uses Evolu's one-tab SharedWorker fallback** by removing `SharedWorker` before Evolu loads. A desktop app has one window, so nothing is lost. Recheck on each Evolu or Tauri upgrade. *Amended 2026-10-30 (B-74):* one window can open two databases at once (a join, an erase), and the fallback serves only one set of Evolu's deps, so a window makes them once and opens every database through them ([SYNC-17]); a second set never started, and the erase and the join hung in the Mac app.
5. **Call `installPolyfills()` from `@evolu/common/polyfills` first**, on the main thread, before any Evolu code. Safari/WKWebView lack `DisposableStack`; Node 24 lacks `Map.prototype.getOrInsertComputed`. (Evolu's workers install their own.)
6. **Headless Node replica** (agent): a ~90-line platform adapter in our code, modelled on `@evolu/react-native`'s in-process `createEvoluDeps`, using `createBetterSqliteDriver` from `@evolu/nodejs` and Node 24's built-in `navigator.locks`, `WebSocket`, `BroadcastChannel`.
7. **Relay:** plain Node locally; Docker Engine on the VPS (`evoluhq/relay` image). Docker Desktop is not needed.

## Consequences

- **Evolu schemas are append-only:** never rename or remove tables or columns, never change a column's type; new columns are fine. Custom properties are rows, so property changes never touch the schema.
- The Node client depends on lower-level exports of `@evolu/common/local-first` that Evolu doesn't document as a public Node client. Pin Evolu versions and cover the adapter with integration tests; revisit if Evolu ships an official Node client.
- The agent's SQLite file is **not encrypted at rest** in Node (the web build uses SQLite MultipleCiphers on OPFS). The file is created world-readable by default, so the agent must create its data directory with mode 0700 under the `todos-agent` user.
  - **Correction (2026-10-15, R-33):** the user is `cinnabar-agent` (ADR 027, ADR 029).
- **A query that fails at run time wedges Evolu:** its database worker runs queries without error handling, so the failing request never answers and every later request waits behind it (found in Phase 2). Generated SQL can't fail this way (fields are validated first); raw SQL fragments are checked against the known columns and functions before they run ([FILT-18]). Worth reporting upstream.
- Evolu's `deleteDatabase` / `deleteOwner` are declared but not implemented (they throw). A future "sign out / wipe this device" needs them.
- Tables prefixed `_` are local-only (never synced) — the natural home for local UI state.
- `@evolu/nodejs` declares conflicting optional peer dependencies (oxlint, tsgolint, TS ≥ 7); installs need `--legacy-peer-deps` or `overrides`.
- Evolu 8 requires TypeScript 7 with `exactOptionalPropertyTypes`; the repo already type-checks with TS 7.
- Evolu's own `vue-vite-pwa` example omits `installPolyfills()` on the main thread and would fail in Safari.
- JSON-array columns merge as a whole, like `props` did. This affects `task.tags` (see open question OQ-11).
- A new dependency set (`@evolu/common`, `@evolu/web`, `@evolu/vue`, `@evolu/nodejs`, `kysely`) enters `packages/storage` and the apps in Phase 1–2.

## Revisit if

An Evolu or Tauri upgrade breaks a gate (rerun the relevant spike step), Evolu ships an official Node client, or iOS web storage proves unreliable in daily use (ADR 016).
