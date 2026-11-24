# 230. Fewer round trips to the database after an unlock

- Status: accepted (by owner, 2026-11-24, in conversation: "you write the ADR to cut requests, which I'm already approving"; the points chosen under that approval are listed in *Consequences*, for the owner to change any)
- Date: 2026-11-24
- Relates to: ADR 224 (the slow unlock; its decision 3 is brought forward here)

## Context

After an unlock on the owner's iPhone, each message to Evolu's database worker arrives seconds late (ADR 224's amendments: build 2163, 1–8 s a message, in whole seconds), for up to half a minute. The cause is still being found (ADR 224: a sysdiagnose during a stall is next). Whatever it is, the job that runs first after an unlock, *Plan reminders as notifications are allowed now*, pays it once for every round trip it makes, and it makes them one after another:

1. this device's *Notifications* switch, then 2. its *Morning summary* switch (`plan()` in `apps/app/src/state/reminders.ts`, through `readLocal`);
3. the tasks that may remind (`reminderTasks`: the ids near now, then 4. those tasks decoded);
5. the Today view (`todayMornings`: `findView`, then 6. its tasks by day).

Six round trips at 4–8 s each is the 35–49 s "Working…" the owner sees; the reads themselves take milliseconds. Two facts make most of them avoidable:

- **This device's values** (the `_ui` table, [UI-90]'s kind: never synced) are read from the database every time on purpose: with several windows, another window's write is heard only after its lock is let go, so a copy held in memory could be stale under the lock (R-304). With one window there is no other writer: the iOS app has one window, by construction.
- **Evolu sends every query started in the same moment as one request** (`queryBatch`, a microtask batch in `Evolu.js`): reads that don't depend on each other, started together, cost one round trip.

## Decision

1. **This device's values from memory** (amended the same day, below): `LocalState.get` answers from a copy of the kept values, loaded at the first read (the start makes one) and kept current by Evolu's subscription to them, which it answers afresh after any window's write (this window's before the write completes); the change listeners (`onChange`) are told only after the copy is current, so a read a change prompts sees it. The one exception is R-304's: a read under the windows' lock (`oneAtATime`, a read-change-write) goes to the database where the app may have several windows (the web app, in browser tabs), since another window's write is heard only after its lock is let go; where the app has one window (the iOS app, the Mac app: a host says so) it answers from the copy too.
2. **Reads that don't depend on each other are started together.** In the plan: the two switches together (from memory anyway, decision 1); `reminderTasks`' and `todayMornings`' reads started together. Their first reads go as one request; their second reads don't meet (Today's comes a few steps later, after its view's dates are read), so the plan's database round trips go from four to three; with decision 1, the job's from six to three. Making the second reads meet would mean reshaping core's view read around Evolu's batching, which a later change would undo unseen: not worth it.
3. **A guard:** a test counts the plan's round trips on the real core, with a storage that sends the queries started in one moment as one request, as Evolu does, and fails at any other count than three, so a later read added one after another shows.

## Sync impact

None: this device's values are never synced, and no write changes. Decision 1 changes who answers a read, not what it answers: the copy holds exactly what this window wrote and what Evolu's subscription last reported.

## Consequences

- The unlock's first job costs three round trips instead of six, so about half of today's wait while the cause stands, and nothing measurable once it is fixed.
- B-195 (a view opened, a task added, slow by a second): its job's reads of this device's values come from memory on iOS; its write still goes to the database, and still pays a late delivery until the cause is fixed.
- Chosen under the owner's approval, for the owner to change: (a) see the amendment; (b) the copy is loaded at the first read, which the start makes, so a read after an unlock never goes to the database; (c) only the plan's reads are regrouped now, as it is the job measured; the refresh after showing is measured by build 2163's lines and regrouped if they show it waiting.
- The ADR 224 investigation goes on: this shortens the wait, it doesn't explain it.

## Revisit if

The cause is fixed and the database answers in milliseconds after an unlock (decision 1 then matters only to battery), or the iOS app gains a second window.

## Amendment (2026-11-24): memory on every host

Accepted (by owner, 2026-11-24, in conversation: "Why not have the Mac and all other apps also read from memory? … conceptually, is reading from memory the better way?", then "Yes, Amend ADR 230 and build it"). Decision 1 first held the copy on iOS alone, as the slow host. The rule is now about when a copy is safe, not which device: every plain read, on every host, from memory; a read under the windows' lock from memory where the app has one window, from the database where it may have several (R-304's case, the only one a copy can get wrong: another window's write heard after its lock is let go). The cost, on the web with several tabs open: a read nothing prompted may see another tab's write a moment late, until Evolu reports it; a read a change prompts sees it, as the copy is current before the listeners are told. R-304's tests keep the lock's case and pass unchanged; a new one holds the claim on real Evolu with two windows: a read another window's change prompts sees it, though the window had read its copy before.
