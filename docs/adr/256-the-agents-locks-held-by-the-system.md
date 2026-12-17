# 256. The agent's locks are held by the system, ending with their process

- Status: **proposed**: the approach chosen by the owner, 2026-12-17, in conversation ("Kernel-held lock", over patching the takeover race or deferring it); its details (decisions 1–7) wait for his acceptance after a design review. D218 in `docs/reviews/2026-10-20-delegated-decisions.md` says why each was picked.
- Date: 2026-12-17
- Amends: ADR 250 decision 23 (a stale lock set aside by one taker at a time) and decision 20's Linux note (the lock reads the boot's id); [AGENT-33] (how a holder is told live), [AGENT-31] (the settings' lock).

## Context

One process may hold the agent's replica ([AGENT-33]); the settings are changed by one command at a time ([AGENT-31]). Both locks were files naming their holder's process id and its start (the kernel's ticks since boot on Linux, `ps`'s start on the Mac), so a lock left by a process that ended could be told apart and taken over, one taker at a time through an exclusive `<lock>.takeover` file, which a taker that ended mid-way leaves behind and the next taker removes once it is 10 s old.

B-269 (the full run of 83b72d0) found that the test of several takers at once was wrong (a slow child took over from a winner that had ended, which is right), and two things beside it:

- **A real race.** Two takers that both find a takeover file left behind can each remove it, the second removing the first's new one, and both then take the lock: two processes on the replica. It needs a taker killed within its milliseconds of takeover, then two takers at once; rare, but the replica is the person's real account.
- **No test can see such races.** With the one-at-a-time step removed from `lock.ts`, the test of six takers at once still passed every run: a takeover lasts microseconds, the takers arrive milliseconds apart.

Judging a holder alive from a file is the source of all of it: process ids are reused, clocks move (the reason the start is read from the kernel), and setting a stale file aside is itself a race needing a lock of its own.

## Decision

1. **Each lock is the system's lock on a file, held by an open connection to it.** Node's own SQLite (`node:sqlite`, in the Node the download ships) opens the lock's file in exclusive locking mode and begins an exclusive transaction; the system keeps that lock until the connection closes or its process ends, however it ends. Nothing in the file says who holds it, and nothing is ever taken over: a process that ended holds nothing. No process ids, starts, boot ids, takeover files or file ages.
2. **New file names**, `service.lock.sqlite` and `settings.lock.sqlite`, so an old file (a JSON lock from an earlier version) is never opened as a database. An update never runs the new version beside the old: the Mac's waits until the old service has ended and fails otherwise, systemd's stop waits for its process. `forget` removes the old names left behind (`service.lock`, `settings.lock`, their `.takeover` and `.new` files) as it does today.
3. **A lock's file is never removed**, neither when it is let go nor by `forget`: removing a file someone holds lets the next taker lock a new file of the same name beside it. `forget` leaves the two lock files (and the `-journal` file beside a held one); Linux's `uninstall` removes the folder with them once no agent runs.
4. **A taker waits up to a second** (`LOCK_WAIT_MS`) before it is refused, so another's brief check (decision 5) never refuses it; past that, it is refused with the holder's words, which no longer name a process: "The agent’s service is running: stop it first." and "Another cinnabar-agent command is changing the settings: run this again once it has." The words "Another process took the agent’s lock at the same moment" go: a taker refused is refused because someone holds it.
5. **Whether a lock is held** (`status`, through `lockProblem`) is asked by taking it without waiting and letting it go at once; a lock whose file isn't there is held by no one, and asking never creates the file.
6. **A held lock stays held for its holder's life:** its connection is kept by the module, so dropping the returned release can't let it go through garbage collection; and nothing else in a process opens a lock's file (on POSIX systems a process's lock on a file ends when it closes any descriptor of that file): the files are named once, in `installationFiles`, and read only by `lock.ts`.
7. **Tests:** a held lock refuses a second taker in the same process and in another; let go, it is taken; a holder killed with `SIGKILL` holds nothing, its file and journal left as they are; six processes at once, each living until all have tried, exactly one takes it; asking whether it is held neither creates the file nor refuses a taker waiting through it. The old tests of process starts, ticks and takeovers go with the code.

## Consequences

- The race class is gone, not patched: the system decides who holds the lock, in one step, and ends it with the process.
- About 90 lines of `lock.ts` go (process starts on both systems, the takeover); the Linux service no longer needs `/proc/sys` for the lock (decision 20 left `ProcSubset=pid` out for it); whether to set it now is B-270, since Node reads other parts of `/proc` and the sandbox change needs its own check on the VPS.
- A message no longer names the holder's process id; `status` and the service manager say whether the service runs.
- The lock relies on the file system's locks working, as SQLite's own safety does: a local folder (the installation's folder always is).
