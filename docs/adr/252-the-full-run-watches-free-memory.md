# 252. The full run watches free memory

- Status: **accepted (by owner, 2026-12-07, in conversation: "Yes, do 1 and add 2")**, to the proposal after the Mac ran out of memory: (1) the full run records free memory and the largest processes while it runs and stops its own tests when free memory runs low; (2) free memory, not only the load, is checked before a full run starts. The thresholds are the author's, under the owner's delegation (D200). Amended by ADR 267 (`arch:check`'s ESLint threads sized by free memory).
- Date: 2026-12-07
- Amends: ADR 065 (the full run's start), ADR 217 (the load is not the only measure of a busy machine)

## Context

On 2026-12-07 the Mac (48 GB) ran out of memory while a full run (`npm run verify:commit`, 08:18–09:31) ran beside two other Claude Code sessions. macOS's *Force Quit* window listed windowed apps holding about 9.6 GB; the rest was held by command-line processes it never lists. The full run is the largest of them: its end-to-end tests (6 browser workers) run beside Evolu's tests and then the snapshots (7 workers), so a dozen browsers at once. Its phone tests went from seconds to minutes each near the end of that stage, the sign of a machine swapping; then macOS began ending its own services (the Wi-Fi, the keychain), and the machine froze until it was powered off. The system log of the last hour was lost with it, so which process tipped it over is not known.

The full run checked only the load before it started (`docs/process.md`; the owner's note, 2026-11-15), and the load doesn't measure memory: it was 17 that morning.

## Decision

1. **Before it starts**, the full run reads the machine's free memory (macOS: `memory_pressure`'s free percentage; Linux: `/proc/meminfo`'s available over total) and refuses to start below **35%**, naming the free percentage and the largest processes, so the person sees what holds the memory.
2. **While it runs**, every 30 seconds it records the free percentage and the eight largest processes by resident memory in `<checkout>/memory-<sha>.log`, beside its log. The record is the measure the next full runs are judged by: what a full run needs, and when.
3. **When free memory falls below 10%**, it stops its own steps (each runs in a process group of its own, so its browsers and workers go with it), says so in its log and its result (a `memory` failure, with the free percentage and the largest processes), and fails. A full run that stopped is run again once the machine has room; it never counts as passed.
4. Each step's process group is also stopped when the full run itself is interrupted (Ctrl-C, a signal), so no browsers or workers outlive it.

The thresholds are a first calibration (D200): 35% to start leaves the run about 16 GB on the Mac before the 10% line; the memory record of the next runs says whether they hold, and they move with the owner's yes.

## Consequences

- A full run never starts on a machine already short of memory, and stops itself before the machine does.
- A full run's memory is measured, so a later change to its stages (fewer workers side by side) is decided on numbers.
- On a busy machine a full run may be refused or stopped where it ran before: the session waits and runs it again, as with a budget missed under load (ADR 217).

## Not chosen

- **Fewer workers always:** slower every time, for a failure seen once; the memory record decides that later.
- **Stopping other programs:** the full run stops only its own processes; other sessions' are theirs.
