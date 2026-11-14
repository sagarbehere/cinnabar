# 202. Phase 6 delivered to the owner's devices unit by unit; Phase 5's exit a rolling week

- Status: accepted (by owner, 2026-11-08, in conversation: "Agreed, write the ADR change and prepare the deploy"); amended by ADR 205 (decision 1 guarded by the deploy); its deploy log moved to `docs/runbooks.md` (ADR 134 decision 10)
- Date: 2026-11-08
- Amends: ADR 199 (decision 3: Phase 6 kept off the owner's devices until Phase 5's week ends), ADR 196 decision 6 as ADR 199 applied it to Phase 6; `docs/phases.md`'s Phase 5 exit

## Context

ADR 199 decision 3 kept Phase 6 on throwaway accounts until Phase 5's week of use ends, so that week tests one build. The owner, the only user, with every device in hand, would rather use Phase 6 as it is built (2026-11-08): feedback while a unit is fresh (the date chips, B-123, came from using the app), unit 1's new columns and repair soaking on the real database before recurrence builds on them, and Phases 5 and 6 tested together, as they will be used. The cost: a moving build makes a problem harder to place, and Phase 5's "a week without data loss" then spans builds.

## Decision

1. **Phase 6 reaches the owner's devices at the end of each unit**, once its reviews are recorded and a full run has passed on its last commit; never mid-unit. Fixes the owner asks for deploy as before.
2. **Before each deploy, an export.** The owner exports from Settings → Data first; `docs/progress.md` records which commit each deploy shipped (a deploy log), so a problem can be placed.
3. **Every device together.** Each deploy updates the web app, the Mac app (a rebuild) and the installed iPhone app (opened and reloaded when it offers the new version), as ADR 200's deploy rule says (`docs/runbooks.md`), before a time or a repeat is set with what the deploy brings.
4. **The risky units soak first.** Unit 6 (the one writer of completions, which every completion passes) and unit 7a (recurrence's first writes) deploy only after a day on a throwaway account with the chaos test passed; other units deploy when they pass.
5. **Nothing half-working is visible.** A unit that would leave part of a feature showing keeps it behind a dev-only switch until it is whole.
6. **Phase 5's exit is a rolling week:** any 7 days in a row of daily use on the Mac, the browser and the iPhone, across builds, without data loss and with the idle check passed, plus the checks by hand already done. The week that started 2026-11-04 counts if nothing is lost.

## Consequences

- Unit 1 (ADR 200 section E: the columns, the reads, the group writer, the instant's repair) deploys now, with B-121; the owner sees no change.
- A problem is placed by the deploy log and the export taken before it.
- ADR 200's deploy rule applies at every deploy, not once.

## Sync impact

None of its own: what each unit writes is its own ADR's (ADR 200's sync impact). Decision 3 keeps the devices on one build, which ADR 200 decision 34 needs.
