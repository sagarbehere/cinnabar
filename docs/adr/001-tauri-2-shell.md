# 001. Tauri 2 shell, one Vue 3 + TS codebase

- Status: accepted (by owner, 2026-09-27); amended by ADR 016 (the iPhone ships as a PWA, not a Tauri iOS app)
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; accepted by the owner on 2026-09-27.

## Context

The app targets macOS, Linux, Windows, iOS, Android and (nice to have) web/PWA. Rollout: macOS local-only first, then the Linux VPS (relay and agent), then iPhone.

## Decision

Use a Tauri 2 shell with one Vue 3 + TypeScript codebase for desktop, mobile and web.

## Consequences

One UI codebase for every platform; Windows comes nearly free. Mobile support depends on Tauri 2 mobile. Amended by ADR 016: the iPhone app ships as a PWA from the web build instead, so Tauri iOS is not used in v1.

## Revisit if

Tauri mobile blocks a gate in Phase 0.
