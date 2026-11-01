# 162. The sync and chaos tests run on the relay that ships (R-196)

- Status: **accepted (by owner, 2026-10-20, in conversation)** for the choice: Q87 (a) of `docs/reviews/2026-10-20-decisions.md`, the real `createRelay` with `hold()` as a proxy, from `infra/relay`'s own install if the root's conflicts; **accepted (by owner's delegation, 2026-10-20)** for how it is installed and where the proxy lives, D12 of `docs/reviews/2026-10-20-delegated-decisions.md`
- Date: 2026-10-20
- Note (2026-11-01, Evolu 8.24.1): `createRelayDeps` now opens Evolu's own SQLite core (`@evolu/nodejs` 4.4's addon), not better-sqlite3, and the root installs `@evolu/nodejs` (packages/storage's Node replica runs its driver); the tests still load the relay from `infra/relay`'s install, so they run what ships.
- Amends: ADR 049 decision 4 (the relay inside the test process); ADR 135 decision 6 (which relay the two-replica tests run through)

## Context

Every test in `tests/sync/` and both chaos tests, Phase 4's exit evidence (ADR 156), ran on `tests/sync/relay.ts`, a 124-line copy adapted from `@evolu/nodejs`'s `createRelay`; the relay that ships is `createRelay` itself, with our gate (`infra/relay/relay.ts`). An Evolu upgrade could change the real one and leave every sync test passing on the copy. ADR 049 chose the copy because `@evolu/nodejs` couldn't be installed and needed a process per test file. Neither holds now: `createRelay` runs in-process on a chosen port (0 for a free one), and `infra/relay` installs it. The root still can't take it: its optional peer `typescript >= 7` conflicts with the root's `typescript` alias to TypeScript 6 (`npm install` refuses, 2026-10-20).

## Decision

1. **`startTestRelay` runs `@evolu/nodejs`'s `createRelay`** with its own dependencies (`createRelayDeps`: better-sqlite3, whose package carries prebuilt binaries, so nothing is built), its database in a temporary folder, admitting every owner (the owner gate is `infra/relay`'s, tested on its own in `relay-refusals.test.ts`). It is loaded from `infra/relay/node_modules`, so it is exactly the version the relay ships; a test holds that install to `infra/relay/package.json`'s pin.
2. **The root's install installs `infra/relay`'s** (`postinstall`: `npm ci` there, from its own lockfile, about a second). The full run reinstalls when either lockfile changed.
3. **`hold()` is a proxy in front of the relay** (`tests/sync/relay-proxy.ts`): it opens the relay's side first, so a refusal reaches the client whole, as from the relay; it keeps the relay's frames while held and sends them in order on `release()`; `cut()` and `restore()` (the browser chaos test's, from `tests/chaos/proxy.ts`, which goes) drop and refuse connections. The relay's errors (its console's `error`) are what `takeErrors()` reports, so a binary frame it can't handle still fails the test that sent it (ADR 097); a text frame the relay ignores without a word, as it ships, where the copy reported one (no test relied on it).
4. **`quiet(ms)`** is the proxy's: nothing held and no frame either way for `ms`. The copy also counted frames the relay was still handling; the harness's `settled()` waits for every replica to hold the same rows besides, which a frame in flight would leave unequal.

## Where this lives

`tests/sync/relay.ts`, `tests/sync/relay-proxy.ts`; `package.json`'s `postinstall`; `scripts/test-impact/full-run.ts` (`installNeeded` over both lockfiles); the version test in `tests/integration/relay-settings.test.ts`.

## Sync impact

None in the product. The tests now exercise the relay's own request handling: one request at a time per connection, in order, each after the previous reply is written, its broadcast limits, its 400 for a connection that names no owner.

## Consequences

An Evolu upgrade is tested by the tests that exist, on the relay it will ship. The 124-line copy goes. A checkout needs `infra/relay`'s install for the sync tests, which `npm install` and `npm ci` at the root now make.
