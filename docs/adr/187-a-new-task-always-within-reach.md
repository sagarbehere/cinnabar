# 187. A new task always within reach, and seen once made: the floating + on touch, *New task* in the view's header with a mouse

- Status: accepted (by owner, 2026-11-01, in conversation: points 1–4)
- Date: 2026-11-01

## Context

On the desktop a new task is made with `N` or the *+ New task* button at the end of the list ([UI-52], [CMD-27]); in a long list that button is many screens down. The phone has a floating + at the bottom right ([UI-24], [UI-25]), always in reach. The owner asked whether the iPad and the desktop should have it too (2026-11-01).

Testing at 10,000 tasks on the iPhone, the owner added a task and lost it: the sheet closed, the task went where [CMD-29] puts a new one (the end of its level, in a view ordered by hand: thousands of rows down), the list didn't move, and the 3-second toast was the only sign it had worked. "Where did it go? Did I add it correctly?" On the desktop this can't happen, as the entry row sits where the task will appear.

Practice elsewhere: a screen's main action sits in chrome that doesn't scroll (Apple's toolbars and navigation bars; Reminders, Mail). On touch, a floating button near the thumb (Material's floating action button; Things on the iPhone and the iPad). With a mouse, a fixed place in the window's own chrome rather than a button over the content (Material moves it to the top of the navigation rail on large screens; Things on the Mac, a toolbar; Todoist, its sidebar): over the content it covers the last rows, which a mouse hovers and clicks.

A new task belongs to the view it is made in: the view's rules give it its values (Today a do date, a tag view its tag, All tasks the Inbox), and one that won't match is marked with where it goes ([UI-42]). So a control beside the view's title says what is true: a new task here.

## Decision

1. **Touch screens, at every size (the iPhone, the iPad):** the floating +, as the phone's ([UI-25]), chosen by the input (a coarse pointer, `windowPointer`), not by the window's width; an iPad with a trackpad keeps it. The list keeps room under its last row, so the + never covers a task.
2. **Mouse windows (the Mac app, a desktop browser):** *New task* fixed in the view's header beside its title, always shown; it runs the command `N` runs (`task.new`), and the entry row opens in the list where the task will appear ([CMD-29]), the list scrolling to it. The label is "New task": the view's title beside it names where.
3. **Both** are hidden where `N` isn't offered (the Logbook, the Trash). The *+ New task* at the end of the list stays, a second way in where the task will appear.
4. **Seen once made:** when the phone's sheet closes after *Add*, the list scrolls to the task made (the last, after *Add another*), selects it and marks it for a moment; a task that leaves the view is shown marked with its destination as now ([UI-42]). The same for any way of making a task that leaves the entry row's place (the palette's *New task*).

## Consequences

- Spec first: [UI-24], [UI-25], [UI-52], [CMD-29] and a line for the header's control and point 4.
- Point 4 is small: the list scrolls to a task by id already, and the store follows a created task for the desktop (`followCreated`, B-39); an end-to-end test at 2,000 tasks in the phone's arrangement.
- Points 1–3 are a header control, the + shown by input rather than arrangement, and its room under the list; snapshots for both.

## As built

- Point 3 (R-339): `N` is offered in the Logbook (`task.new` has no `when`; [CMD-20] makes a completed task there), so "where `N` isn't offered" doesn't hold for it. What hides both controls is `offersNewTask` (`packages/core/src/views.ts`): every view but the Logbook, by the view's id; the Trash is a screen with neither. The owner kept them hidden (Q117, 2026-11-02, in conversation): `N` stays the keyboard's way to log a finished task.

## Not decided here

The owner's other two questions of 2026-11-01, answered in conversation: *collapse all / expand all* (worth building, in the view's "⋯" and *View options* with a key, after a model for collapsed tasks that doesn't store thousands of ids: per view, "collapsed unless opened"), and a temporary sort (a hidden mode unless shown like the quick filter's bar; dragging off while it's on; lower priority once point 4 is in). Each gets its own ADR when taken up.

## Sync impact

None: controls and scrolling, no stored value.
