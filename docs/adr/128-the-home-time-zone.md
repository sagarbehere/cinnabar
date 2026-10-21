# 128. The home time zone: one synced setting, the agent's "today", and every context given its clock

- Status: decisions 1–4 **accepted (by owner, 2026-10-16, in conversation)**: Q39 (b) of `docs/reviews/2026-10-16-decisions.md` (only the synced home time zone and the agent's "today" were Phase 4's; ADR 136 moved both, with the agent, to Phase 6, [DATA-42]), with ADR 035 decision 3 and its settled point 4 as already accepted (2026-09-30). Decisions 5–6 **accepted (by owner, 2026-10-17, in conversation)**: the recommendations, asked as details neither answer settled.
- Date: 2026-10-17
- Amends: ADR 035 ("Scheduled": decision 3 is Phase 4's; decisions 1–2 and 4–9, times of day, fixed due and deadline times, `now`, come later); [DATA-03], [FILT-09], [DROP-02] (which zone "today" is in); ADR 073 (`createContext` takes its clock)

## Context

The 2026-10-16 review (R-115) found ADR 035 accepted and in Phase 4's scope with no spec rule, while [DATA-03], [FILT-09] and [DROP-02] say "the device's local timezone". The agent's replica runs on the VPS, whose zone is not the owner's, so its "today" would be a day behind between midnight and 05:30 in India. `createContext` falls back to `systemClock` (the host's zone), so a caller that forgets the clock gets the wrong "today" silently. The owner chose Q39 (b): of ADR 035, only the synced home time zone and the agent's "today" now.

## Decision

1. **The home time zone is one synced setting** (`home_time_zone`, an IANA zone name such as `Asia/Kolkata`), in a `setting` row whose id derives from its key ([DATA-27]'s pattern), checked by `settingProblem` (a zone the platform knows) and read through `readSetting`, so a value this version can't use reads as never set (ADR 124 decision 1). A new spec ID says so.
2. **A device keeps its own zone for its own "today"** (ADR 035 decision 3); **a replica with no device of its own (the agent) uses the home zone**: its clock is `zonedClock(homeZone)`. [DATA-03], [FILT-09] and [DROP-02] say "the clock's zone: the device's own, or the home zone for a replica with no device of its own"; `agent-api.md` says where the agent's clock comes from.
3. **Written once when this device creates an account**, as the creating device's zone (ADR 035 decision 3's default; ADR 083's moment, the only start-up write §4 rule 4 allows), and kept by a restored or new device (ADR 035 settled point 4).
4. **`createContext` requires its clock**: no default to the host's zone, so no caller gets one silently (R-115).
5. **An account made before this has no row.** Nothing writes it at start-up (§4 rule 4), so it stays unset until the person chooses. A device shows it as unset with its own zone offered; the agent, with no zone of its own, refuses what needs "today" (a view or filter with a relative date, a relative date it sets) with "Set a home time zone in Settings → General first.", rather than guess the VPS's zone. Not chosen: reading the unset value as UTC (silently a day off for half the day in India), or as the agent host's zone (the bug R-115 names).
6. **Settings → General has "Home time zone"**: the zone, a picker of the platform's zones (`Intl.supportedValuesOf('timeZone')`) with this device's zone first, and the command `settings.setHomeTimeZone` ([CMD-01], so the palette reaches it as "Set home time zone…"). One undo step like any setting.

## Sync impact

One new synced row; a concurrent change on two devices: the later write wins, as for the week start.

## Consequences

- The agent's "today" is the owner's, wherever the VPS is.
- Every `createContext` caller names its clock (the app's `systemClock` or `clockOnDay`, tests' `fixedClock`, the agent's `zonedClock`).
- ADR 035's other decisions keep their design and wait for a later phase; `docs/phases.md` says so.
