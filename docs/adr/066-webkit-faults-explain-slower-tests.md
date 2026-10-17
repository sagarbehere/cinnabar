# 066. The full run says when WebKit logged its own faults, so a SLOWER WebKit test explains itself

- Status: accepted (by owner, 2026-10-10, in conversation: option C, try Playwright 1.64.0 first, and if it still faults, say so beside SLOWER lines); amended by 078 (traces of SLOWER WebKit tests); superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-10
- Amends: ADR 045 (what the full run reports about tests that got slower)

## Context

Measured on 2026-10-10 (the Mac, Playwright 1.63.0, macOS 26.6):
- About one full run in five had one WebKit test 4–6× slower, a different test each time; Chromium never. Eight WebKit-only runs: one had every worker slow for ~45 s, two had one slow test each.
- During a slow test, one WebKit page process used ~190% CPU while macOS's `ReportCrash` ran. WebKit's networking process had logged a *simulated* fault (`ExcUserFault`, `NetworkConnectionToWebProcess::didReceiveInvalidMessage`: it rejected a message from a page process): 29 that day, in clusters that fall in the slow stretches, 20–30 s before the slow tests (macOS takes that long to write a report). The reports don't name the message, and the system log wasn't readable. Correlation, not proof: under heavy load (a load average of ~13 then, with other apps busy) the faults may be a symptom as much as a cause.
- Three WebKit runs on 1.63.0 later that evening logged none; three on 1.64.0 (WebKit 627) logged one, the same fault. So 1.64.0 doesn't remove it, and no upgrade is made.

## Decision

1. **No Playwright upgrade** for this: 1.64.0 logs the same fault.
2. **The full run reports WebKit's faults during the run**: after the SLOWER lines, "WebKit logged N internal faults during this run (times)", and, when a WebKit test was SLOWER, that it may be their cost rather than a regression. Nothing else changes: SLOWER lines are still printed and logged (ADR 045).

### What makes each rule true

- Rule 2: `webkitFaultsBetween()` in `scripts/test-impact/environment.ts` (the fault's local time from the report's name; macOS rewrites the files' times later, so their modification time can't be used), unit-tested; `verify:commit` calls it with the run's start and end. Where there is no report folder (the Linux VPS), it finds none.

## Where this lives

`scripts/test-impact/environment.ts`, `scripts/verify-commit.ts`: the "Which tests a change can affect (the test tiers)" row of `docs/architecture.md` §1.

## Sync impact

None.

## Consequences

- A SLOWER WebKit line during a run with faults reads as environmental; one without faults is still a lead.
- The cause inside WebKit stays unknown; it doesn't fail tests.

## Revisit if

A WebKit test fails (not just slows) in a run with faults, or a later Playwright no longer logs them, or the VPS shows the same slowdowns (it has no such reports).
