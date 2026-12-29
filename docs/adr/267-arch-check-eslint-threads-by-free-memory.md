# 267. arch:check's ESLint threads by free memory

- Status: **accepted (by owner, 2026-12-29, in conversation: "cap arch:check's ESLint threads by free memory")**. The figures (the memory per thread, the base, the margin) are the author's, under the owner's delegation (D221).
- Date: 2026-12-29
- Amends: ADR 252 (the full run's memory: its largest single step now sizes itself)

## Context

`arch:check` runs ESLint's type-aware pass on the cores but four (`eslintThreads`: 10 on the Mac's 14), chosen for time alone (206 s on one thread, 66 s on ten, 2026-11-01). Measured 2026-12-07, after the Mac ran out of memory (ADR 252): ESLint held about **25 GB at 10 threads (50 s)** and **12.5 GB at 4 (115 s)**, so about 2.1 GB a thread over a base of about 4.2 GB. On the 48 GB Mac with other sessions running, 25 GB is more than half of what is left; ADR 252's start line (35% free, about 17 GB) lets a full run start with too little for ten threads.

## Decision

1. **ESLint's threads are the fewest of:** the cores but four (as before), and as many threads as the free memory holds. That is the free memory, less ADR 252's stop line (`STOP_MIN_FREE_PERCENT` of the total, so ESLint alone never takes a full run to its stop), less a **5 GB** base, divided by **2.5 GB a thread**. The result is at least one thread.
2. Free memory is read as ADR 252 reads it (macOS: `memory_pressure`'s free percentage; Linux: `/proc/meminfo`'s available over total), by the one reader both use (`freePercentNow`, `scripts/test-impact/memory.ts`), once, when the pass starts.
3. The figures are rounded up from the measurement (2.5 against 2.1 a thread, 5 against 4.2 as the base): at 10 threads they predict 30 GB against the 25 measured.

## Consequences

- With 80% of the Mac free (38 GB) it still runs ten threads; near ADR 252's start line (35%, 17 GB) it runs two (between 115 s at four threads and 206 s at one).
- A tight machine makes `arch:check` slower, never failing.
- `verify:fast`'s pass (`ARCH_FAST=1`, no type-aware rules) takes the same cap; its memory is far smaller, so it rarely matters there.

## Not chosen

- **Fewer threads always (4):** 65 s slower on every run, for a squeeze that happens only on a busy machine.
- **Watching memory while ESLint runs:** ESLint fixes its threads when it starts; ADR 252's watch already stops a full run that runs low.
