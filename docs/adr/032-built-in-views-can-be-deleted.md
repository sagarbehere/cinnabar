# 032. Built-in views can be unpinned and deleted; retired ones become yours

- Status: accepted (by owner, 2026-09-29); amended by ADR 083 (seeded only when an account is created; only listed ones retire)
- Date: 2026-09-29
- Supersedes: [VIEW-02] "built-in views can be edited but not deleted".
- Amends: ADR 031 (its migration goes).

## Context

ADR 031 removed the built-in This week view with a migration that deleted that one row whenever the app loaded. The owner found that too heavy: special-case code kept forever because a view was removed during development. That raised the question why built-in views can't be deleted at all.

Nothing depends on the built-in view rows. Inbox, Someday and "processed" are flags on tasks, not views; commands and the agent set the flags. Reset works only for built-ins, which is fine: a deleted view has nothing to reset. The app creates only *missing* built-ins, and a deleted row still counts as present, so a deletion sticks, also across devices. The lock was caution, and it went against the owner's preference for user-changeable defaults over locked behaviour.

## Decision

1. **Built-in views are views like any other**, except that they can be reset to their defaults. They can be unpinned and deleted from the sidebar's right-click menu, the command palette and Settings → Views, with Undo. The Inbox gets no special treatment (owner's decision).
2. **Settings → Views has "Restore built-in views"**, which brings back every deleted built-in view as the app first made it, pinned. It is also a command.
3. **A built-in the app no longer ships becomes an ordinary view of yours**: whenever the app loads or refreshes its data (so also after an import, or later a sync from an older device), a view marked built-in whose seed no longer exists is no longer marked built-in. Nothing is deleted behind your back; you keep it or delete it.
4. ADR 031's This-week-specific migration, its spec rule ([DATA-36], withdrawn; the ID is not reused) and its test go; rule 3 covers that view.

## Consequences

- Deleting the Inbox view deletes no tasks. Captures still get the Inbox flag and appear in Anytime and All tasks; the "Added to Inbox" toast then names a view you don't have. Restore brings it back.
- When the open view is deleted, the app shows the first view left.
- The owner's This week becomes an ordinary view on the next start; the owner deletes it once.

## Revisit if

Deleting a built-in by accident turns out to be common enough that Undo and Restore aren't enough.
