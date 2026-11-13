# 073. One clock for now, today and the start of a day; today advances on its own

- Status: accepted (by owner: decisions 1–5 on 2026-10-01, in conversation, as R-04's canonical owners and migration with the review's recommendations; decisions 6–9 on 2026-10-11, in conversation); amended by ADR 128 (`createContext` takes its clock, with no default; a replica with no device of its own uses the home time zone); decision 10 added by the owner, 2026-10-20, in conversation (Q90 of `docs/reviews/2026-10-20-decisions.md`, R-203); decision 10 amended 2026-11-09 (by the owner's delegation, D112: the zone read once per run of code); decision 6's tick amended 2026-11-13 by the owner's delegation (D156, R-453 of the 2026-11-13 review): the minute's turn is the one tick, noticing a new day and a jump of the clock
- Date: 2026-10-11
- Implements: ADR 035 decisions 3 (in part: the clock carries a time zone; the synced home time zone itself stays in Phase 4), 5 (in part: today advances without a data change) and 9 (tests under several time zones)
- Amends: [DATA-03], [DATA-27]

## Context

R-04: the local date is computed four ways, the weekday four ways, an ISO-date check six times by regex (one accepts `2026-02-31`), and the week start defaults to Monday in eight places. `TaskList.vue` reads `Date.now()` for today, so `?today=` doesn't apply there. Filter's `localDayStartInstant` uses the host's time zone, while today comes from the caller's clock: on a UTC server with a home zone (the agent, Phase 4), "created today" and "today" disagree. `devClock` takes today from the URL but now from the wall clock. And today never advances while the app is open: `state.today` and the compiled filters' today are both taken at refresh, and nothing refreshes at midnight (no timer in the store or ui; checked 2026-10-11).

## Decision

1. **The `Clock` (core) is the only source** of now, today, the time zone and the instant a day starts: `Clock { now(); today(); timeZone; dayStart(date) }`. `systemClock` uses the device's zone (`Intl`); a clock for another zone (the agent's home zone, Phase 4) is built the same way.
2. **Filter never reads the host zone.** `TimeContext` gains `dayStart(date)`, supplied from the clock; `dateBounds` uses it for timestamp fields, and `localDayStartInstant` goes.
3. **One of each:** `localIsoDate(instant, timeZone)` (core, used by the clock), `weekday` and `DEFAULT_WEEK_START` (filter), `isIsoDate` for every ISO-date check. The week start comes from the setting, else `DEFAULT_WEEK_START`; `CoreOptions.weekStart` (never passed) and filter's `weekStart = 1` parameter defaults go.
4. **The UI shows dates with one module**, `packages/ui/src/logic/format.ts`, built on filter's helpers: the header's date, the date picker's month and weekday names, the short date, "N ago", and "Today" in the bulk pane as in the detail pane. No `toLocaleDateString` and no hard-coded locale elsewhere.
5. **One frozen clock** for tests and the seed (`fixedClock`), and the store always passes today to `TaskList` (`localToday` goes).
6. **Today advances on its own.** The store asks the clock for today once a minute and when the window becomes visible again; when it has changed, it sets `state.today` and refreshes, so lists, chips and the compiled filters move to the new day together. A minute's poll costs one `Intl` call; a refresh happens only when the date changes. ADR 035's per-minute overdue checks for timed deadlines (Phase 4) build on the same tick.
7. **The dev clock agrees with itself.** With `?today=`, `now()` is that date at the current time of day, still advancing, so a task created in an E2E test has `created_at` on "today" and in order.
8. **Tests under three time zones.** The filter's compile/evaluate agreement tests and the clock's tests run under `TZ=Asia/Kolkata`, `UTC` and `America/Los_Angeles`, with a clock zone different from the host's, as one extra Vitest run of those files per zone in each tier (`npm test`), not the whole suite three times. Measured 2026-10-11: `compile.test.ts`, `clock.test.ts` and core's `dates.test.ts` take about 0.3 s per zone (0.6 s with Vitest's start-up), so under 2 s in all. `vitest.config.ts` refuses a listed file that doesn't exist.
9. **Order of work**, one unit each: (a) the clock and the filter's day start (decisions 1, 2, 7, 8); (b) one of each and the week start (decisions 3, 5); (c) the date formats (decision 4); (d) the today tick (decision 6). The existing signatures `clock-new-date` and `clock-now` keep `new Date(` and `Date.now()` out of product code except the clock, filter's dates, ui's format and timing; their allowed lists name `clock.ts` instead of `context.ts`.
10. **The device's clock follows the device's zone** (Q90, R-203): `systemClock` reads the zone afresh in each run of code (once within one: the sweep of 7114143 found 30,000 reads in one Select all, each building an `Intl.DateTimeFormat`; amended 2026-11-09 by the owner's delegation, D112), so `today`, `dayStart` and `timeZone` change together when the device's zone does; nothing copies the zone at start. A change of zone is a new day for the tick of decision 6 (it refreshes) even when the date is the same. A clock built for one zone (the agent's home zone, a test's) stays in it.

### What makes each rule true

- Decisions 1–2: `Clock` in `packages/core/src/context.ts`; `TimeContext.dayStart` in `packages/filter/src/dates.ts`, used by `dateBounds` (`resolve.ts`). Tests: `packages/core/src/clock.test.ts` (`dayStart` and `today` in four zones, including daylight-saving changes and a zone that skips midnight); in `packages/filter/src/compile.test.ts`, a timestamp's bounds from the context's day start, and the agreement property test with rows either side of it; the context's zone is Tokyo (`tokyoDayStart`), unlike any host zone. These files and core's `dates.test.ts` run under each `TZ` (`ON_THREE_ZONES`, `vitest.config.ts`).
- Decision 3: `packages/core/src/dates.test.ts` (a typed `2026-02-31` is no date); `settings.test.ts` (the default week start); filter's `TimeContext.weekStart` and `startOfWeek`/`endOfWeek` take the week start with no default, so leaving it out fails to compile; signatures in `scripts/arch/signatures.ts` (`clock-new-date`, `clock-now`, `iso-date-regex`, `weekday-names`), whose baseline counts this unit lowers; `knip` drops the copies.
- Decision 4: `formatHeaderDate`, `formatPaneDate`, `formatShortDate`, `formatAgo`, `WEEKDAY_NAMES`, `DATE_LOCALE` and `formatDeletedAt(iso, today, timeZone)` in `packages/ui/src/logic/format.ts`; times made from an instant use core's `localIsoDate`/`localTimeOfDay` with the clock's zone (the detail pane's created date took the UTC date before, and the Trash's time the host's zone). Tests: `packages/ui/src/logic/format.test.ts`, also run under the three zones; signatures `locale-date-format` and `weekday-names`.
- Decision 6 (since 2026-11-13, R-453, D156): one tick, the minute's (`createMinute` in `packages/ui/src/logic/minute.ts`, on `whileShown`, R-306): at each minute while the page is shown, none while it is hidden, and at once as it is shown again (`PageLife`, ADR 175); the store's `minuteTurn` (`apps/app/src/state/loading.ts`) refreshes when the day (date or zone) changed or the clock moved more than `CLOCK_JUMP_MS` since the last turn (a wake, the clock set), and otherwise moves the minute; store tests in `apps/app/src/state/store.test.ts` and `reminders.test.ts`; `tests/e2e/today.spec.ts` with Playwright's `page.clock`: at 23:58 the header says Sunday, three minutes later Monday, with no change to the data. Before: a second tick, `createTodayTick` every `TODAY_CHECK_MS`, unaligned with the minute, so for up to a minute after midnight the schema's today ran ahead of the list's.
- Decision 7: `clockOnDay` in `packages/core/src/clock.ts`, used by `devClock` (`apps/app/src/dev.ts`); `clock.test.ts`; `tests/e2e/today.spec.ts`: with `?today=`, a new task matches `created = today` (it fails on the old dev clock). The entry row's summary date under `?today=` is checked by `tests/e2e/quick-entry.spec.ts` ("Do Mon 28 Sep"); since unit (b), TaskList always gets today from the store (its `quick` prop is required, and `localToday` is gone).

## Sync impact

None: stored values don't change. "Today" was always each device's own; this only makes every reader use the same one.

## Consequences

- An app left open overnight shows the new day within a minute of midnight, or as soon as the window is shown again.
- Phase 4's home time zone needs only a clock built for that zone.

## Revisit if

A minute is too coarse (timed deadlines in Phase 4 may want a timer to the next due time), or the extra time-zone runs grow slow.
