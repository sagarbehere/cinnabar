# 136. The phone before the agent; the web app on Cloudflare Pages

- Status: **accepted (by owner, 2026-10-18, in conversation)**; amended by ADR 196 (Phase 6 may start before Phase 5's exit, kept off the owner's devices until the week ends); amended by ADR 199 (Phase 6 is times of day, recurrence and notifications, 7 a native iOS and iPadOS build, 8 the agent)
- Date: 2026-10-18
- Amends: ADR 016 (the static host: Cloudflare Pages, not the VPS)

## Context

The phase plan had Phase 4 turn sync on and build the Hermes agent, Phase 5 the iPhone, Phase 6 recurrence and notifications. The owner has one Mac, so a second device for testing sync is the browser (the web build at `app.cinnabar.app`) or the phone. The owner wants fully working apps on the Mac, in the browser and on the iPhone, in daily use, before the agent comes in.

Nothing needs the agent first: the operations it will call exist by id (ADR 077); a headless replica was proven in Phase 0 (ADR 014, G5); and the browser and the phone are real second and third replicas for the convergence tests.

## Decision

1. **The phases, in this order:**
   - **Phase 4 — sync on, Mac and browser:** the relay setting (OQ-24), onboarding, Settings → Sync, the web app at its own address (this deployment's in `docs/runbooks.md`), the PWA basics ([UI-39], [UI-40]), the data guards in `docs/backlog.md` before the first synced write. Exit: the Mac app and the browser converge under a scripted chaos test; sync survives 10+ minutes idle ([SYNC-12]).
   - **Phase 5 — the phone, fully:** phone layouts, quick-add, gestures, the storage-pressure check. Exit: a week of daily use on the Mac, the browser and the iPhone without data loss.
   - **Phase 6 — the Hermes agent:** `apps/agent`, its tools and audit log, its own user, the home time zone. Exit: the Mac, the phone and the agent converge under the chaos test; Hermes runs `run_view` on Today's id (ADR 129), `create_task` and `move_task` end to end.
   - **Phase 7 — recurrence and notifications.**
2. **The web app is served by Cloudflare Pages** at an address of its own ([SYNC-14]; this deployment's in `docs/runbooks.md`), not from the VPS: no server to run, and Cloudflare is already in the path (it ends TLS for the relay's tunnel). Anyone running Cinnabar can use any static host.
3. Spec IDs move with their phase: the agent's ([AGENT-*], [SYNC-09], [SYNC-13], [DATA-42]) to 6, the PWA's basics ([UI-39], [UI-40]) to 4, recurrence and notifications to 7.

## Where this lives

`docs/phases.md`; the phase markers in `docs/spec/agent-api.md` (its default), `docs/spec/sync-security.md`, `docs/spec/data-model.md` and `docs/spec/ui.md`; [SYNC-14]'s text.

## Sync impact

None: the order of work only.

## Consequences

- Sync is tested by the owner on two devices from the start of Phase 4, and on three in Phase 5, before an unattended writer (the agent) is added.
- The agent's spec waits two phases; `npm run spec:check` expects its tests in Phase 6.

## Revisit if

Something the agent needs turns out to shape sync or the web app (then it moves earlier).
