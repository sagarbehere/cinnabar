# 004. Sync: Evolu, subject to Phase 0 gates

- Status: accepted (by owner, 2026-09-27)
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; accepted by the owner on 2026-09-27 after the spike (ADR 014).

## Context

Single-owner, end-to-end-encrypted sync across devices through a self-hosted relay that only sees ciphertext.

## Decision

Use Evolu (MIT; SQLite + CRDT + E2EE + self-hostable relay), subject to the Phase 0 spike gates G1–G6 (results in ADR 014). Fallback: DIY encrypted op-log sync (spec/sync-security.md, fallback section). Evolu sits behind the `StorageAdapter` interface in `packages/storage`.

## Consequences

Least code for single-owner E2EE sync. Evolu merges per column with last-writer-wins, which affects how custom properties are stored (decided in G6). Until Phase 4 the macOS app runs local-only, but still stores data through the Evolu adapter.

## Revisit if

Any Phase 0 gate fails.
