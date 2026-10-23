# 159. The store is built in layers, and starts as the queue's first job (R-145, R-144)

- Status: **accepted (by owner's delegation, 2026-10-20)**: R-145 and R-144 as `docs/reviews/2026-10-20-architecture-review.md` frames them; the seam of decision 2 is D5 of `docs/reviews/2026-10-20-delegated-decisions.md`; amended by ADR 181 (decision 4: the repairs are the job after the start)
- Date: 2026-10-20
- Amends: ADR 053 decision 5 (start-up is a job too); ADR 057 (the refresh's steps, and no refresh beside another); ADR 112 decision 3 (the order `store.ts` creates the modules in)

## Context

`store.ts` composes the state modules (ADR 112), but not in an order: about twenty lambdas reached modules defined further down (46 references `no-use-before-define` counts), and five real cycles hid among them (loading and selection, loading and lingering, commands and the entry row, commands and Settings, Settings and the controls). The refresh's steps beyond the list were a hand list in the store (`reloadScreen`), which a module showing loaded data had to remember to join.

R-144 is that order's cost. The storage's change signal was wired, and the account connected, while the store still awaited `thisDevice` and ran its first refresh outside the queue. A change in that window posted "Show the changes", whose refresh reached `sync.reload()` before `sync` existed: a `ReferenceError` and a toast (the review's probe). `refresh` coalesced overlapping calls only because that first one ran outside the queue.

## Decision

1. **The store is built in layers, synchronously, each module after everything it calls:** the registry and the state; toasts and the queue; loading; the Trash; the change tracker; the sidebar's chrome; lingering; selection; the panes; commands; the tag list; the row editor, the entry row, the menus, the view editor, the quick filter and the pickers; dragging; this device's keeping and new versions; the controls; Settings; sync. `@typescript-eslint/no-use-before-define` (`variables: true`, `functions: false`) on `apps/app/src/store.ts` keeps it so.
2. **One seam for the one cycle the design has.** A command calls the UI's actions (`UiActions`), which open screens and pickers that run commands. `createCommands` gets what lies above it (the UI actions for a target, `propertyCreated`, `settingsList`, `quickFocus`, `followCreated`) once, through `connect(above)` at the end of construction; a command that runs before it throws. The other cycles go by moving a lookup down: selecting by key is `selectIn` (`state/selection.ts`), which loading calls itself; a view's control target is `viewTarget(state, id)` (`target.ts`), which the controls and Settings both use.
3. **Each module adds its own step to the one refresh** (`loading.onRefresh(step)`, ADR 057): after the list's own steps, in the order the modules are built (the Trash, lingering, the tags, the view editor, the picker, Settings, sync). `reloadScreen` goes. A module that shows loaded data and adds none shows it stale; `keeping` adds none, since what the browser says is read when Settings → Data opens.
4. **Start-up is the queue's first job** (ADR 053 decision 5). Once built, the store queues `start`: the account's seeding and repairs (`startAccount`, and the repair toast), the joined account's note and the browser's answer (`keeping.start`), and the first refresh. It goes through `enqueueOrThrow`, which runs a job like any other but hands its error to the caller instead of reporting it, so App.vue still shows [UI-73]'s "couldn't open". No watchdog releases it (review F1 of 54de762): start-up had no time limit before, a large account on slow storage may take longer than the queue's 10 s, and a released start would let the refresh queued behind it run beside it; the jobs behind it wait. `start` subscribes the storage's change signal after `startAccount`'s own writes (as before, they aren't a change to show) and before it reads anything: a change from then on posts a catch-up that waits behind `start`. Right after queuing `start`, the store subscribes the new day and a new version's notice and exposes the queue to the end-to-end hold, so what they post waits behind it too.
5. **`refresh` has no coalescing.** Inside the queue no refresh can overlap another (the catch-up, the new day and `start` are all jobs).

## Sync impact

None written anew: `start` writes what `startAccount` wrote before (seeds for a new account, repairs), inside a job now. A change from another device during start-up is no longer an error; it is shown by the catch-up job queued behind start.

## Consequences

- A test of the probe (`apps/app/src/state/store.test.ts`): a change written from elsewhere while start-up reads gives no toast, and the list then shows both tasks. It fails before this change.
- `createAppStore`'s size falls; a new module goes where its calls allow, and the lint rule says when it doesn't.
- `connect` is the one place a module above reaches a module below. A second need of commands from above joins its type, not a new lambda.

## Revisit if

A second cycle appears that a lookup moved down can't cut: then the store wants a different split (commands from their UI), not a second seam.
