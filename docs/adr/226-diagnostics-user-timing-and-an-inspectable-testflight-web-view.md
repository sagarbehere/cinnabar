# 226. Diagnostics: each job's steps as User Timing, and the TestFlight build's web view inspectable from Safari

- Status: accepted (decision 1 by owner, 2026-11-23, in conversation: of "User Timing + Safari-inspectable TestFlight web view / OpenTelemetry / not now", "User Timing + Safari"; decisions 2–4 by owner's delegation, 2026-10-20, as the details it leaves); amended by ADR 232 if accepted (diagnostics at the launch)
- Date: 2026-11-23
- Amends: ADR 223's measure (how its steps can be seen besides the log's lines)

## Context

ADR 223's measure writes a slow job's line to the diagnostic log ([UI-113]): a job's name and its five slowest steps. The slow unlocks on the iPhone (ADR 224 waits on build 2090's lines) may need more than a line: the order of the steps, what ran between them, what the page did that no step names. The owner chose, of three options (`docs/progress.md` item 1w), User Timing under the measure and the TestFlight web view inspectable from Safari on the Mac, over OpenTelemetry (a dependency for the same view, with no export off the device) and nothing.

Two cost recorders already charge each job with what it waited on (R-524): ADR 186's ceilings in dev builds (`jobCosts`, the runner's `around`, a second storage wrapper in `dev.ts`) and ADR 223's measure (`jobMeasure`, the runner's `begin`/`end`). Adding User Timing to one of them would make it a third view of the same thing.

## Decision

1. **Every job and every step the measure times is a User Timing entry**: a job as a `performance.measure` named by the job ("job: Plan reminders"), each step inside it as one named by its label ("the database", "iOS: schedule 12 reminders"), so Safari's Timelines (and any browser's Performance panel) show them on the page's own timeline beside layout and scripts. Nothing is kept or sent: the entries live in the page and are cleared at each job's end once read, so they don't grow.
2. **One recorder per job (R-524).** The measure (`jobMeasure`) is the one recorder: it runs in dev builds as well as on iOS, and tells its listeners each job's steps as it ends; ADR 223's slow-job line and ADR 186's ceiling (its "the database" count; the rows drawn stay a counter of their own) are its listeners, and the User Timing entries its timeline (on the page's own clock: the sums keep the wall clock, which runs on while the device sleeps, as build 2090's lines did). The runner keeps one hook (`begin`/`end`); `around` and `dev.ts`'s counted storage go.
3. **The web view inspectable in TestFlight builds only**, by WebKit's public `isInspectable` (iOS 16.4 and later; earlier, nothing), set by the shell when it is built with the `inspectable` Cargo feature, which `npm run testflight` turns on. Not Tauri's `devtools` feature: in a release build it also sets a private WebKit preference, which App Store review refuses. Anyone with the build and a Mac it trusts can then read the page, its data included, as the owner can on their own iPhone; so it is off in any build that isn't TestFlight's.
4. **Before the launch**, with *Diagnostics* off Settings (ADR 208 decision 13): the `inspectable` feature comes off `npm run testflight`, or its build for the App Store goes without it.

## Where this lives

`apps/app/src/job-measure.ts` (listeners, the User Timing timeline), `apps/app/src/job-ceilings.ts` (the ceiling as a listener), `apps/app/src/runner.ts` (one hook), `apps/app/src/dev.ts`, `apps/app/src/store.ts`; the shell's `apps/app/src-tauri/src/lib.rs` (`inspectable`), `Cargo.toml`'s feature; `scripts/lib/testflight.ts` (`iosBuildArgs`).

## Sync impact

None: nothing is written or synced.

## Consequences

- The owner can open Safari → Develop → the iPhone → Cinnabar while a TestFlight build runs, and record a timeline through a slow unlock with each job and step named.
- The measure runs in dev builds too: its cost (a clock read per step) is already paid on iOS.

## Revisit if

A diagnosis needs what happens while the page is frozen (iOS's own logs), or off the owner's devices.
