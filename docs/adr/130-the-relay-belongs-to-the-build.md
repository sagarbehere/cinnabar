# 130. The relay belongs to the build: onboarding doesn't ask for one, and the CSP names its host

- Status: **accepted (by owner, 2026-10-16, in conversation)**: Q40 (a) of `docs/reviews/2026-10-16-decisions.md` (the recommendation).; superseded by ADR 137 (proposed: the relay becomes a setting on each device)
- Date: 2026-10-17
- Amends: ADR 093 (the relay's host joins `connect-src` from the build's own setting, never from a URL typed at run time); [UI-23], [SYNC-15], [SYNC-18]

## Context

The Mac app's Content-Security-Policy is fixed when the app is built (`APP_CSP`, `scripts/lib/tauri-config.ts`, ADR 093), and ADR 093 said Phase 4 adds the relay's `wss://` host "when the relay URL is known". Yet [UI-23] had onboarding ask for "the relay URL", and Phase 4's plan had Settings show it, so a relay typed on another host would be refused by the policy, silently in the built app, where the end-to-end tests don't run (ADR 093 decision 3). The 2026-10-16 review (R-117) asked where the relay belongs; the owner chose the build (Q40 (a)): one person, one relay, on their own VPS.

## Decision

1. **The relay URL is part of the build.** One build setting names it; the app syncs through it, and the CSP's `connect-src` names its host and nothing wider (no `wss:` for any host). A new spec rule, [SYNC-19], says so.
2. **Onboarding doesn't ask for a relay** ([UI-23]); **Settings shows the one in use**, read-only. Another relay means another build.
3. **[SYNC-15]'s "configured relay URL(s)" is the build's relay**, or none when sync is off.
4. Until Phase 4 there is no relay: `connect-src` is Tauri's IPC only, and `tests/integration/tauri-config.test.ts` holds it to exactly that, so the relay's host is added on purpose, by name.

## Sync impact

None now. In Phase 4 every device of the account is a build that names the same relay.

## Consequences

- No run-time path can point the app at a host its policy refuses.
- Moving the relay to another host is a rebuild, which for one person's own VPS is acceptable.
