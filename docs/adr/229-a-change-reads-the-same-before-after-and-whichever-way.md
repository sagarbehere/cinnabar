# 229. A change reads the same before, after, and whichever way it was made

- Status: accepted (by owner, 2026-11-23, in conversation: the principle and its five cases, "It sounds right to me"; the details below by owner's delegation, 2026-10-20, D183)
- Date: 2026-11-23

## Context

The second and third user tests and ADR 212's tester found the words around a change inconsistent (B-161, B-172, B-177):

- P says "Set Priority"; a drop into a priority's rows says "priority → P1" (the key, not the name). The date keys say "Set due date"; a drop on Upcoming says "do → Sun 27 Sep".
- A drop between rows of another priority's group may set the priority *and* reparent the task. Its hint names only the parent ("Nest under “Todo app”"), its toast only the value: neither says both, so nobody could tell beforehand.
- A drop that changes nothing shows no toast, so it looks as if it didn't take.
- N on a subtask's row makes a subtask, but its toast says "New task" or "New subtask" depending on how the view is sorted.
- A tooltip in a grouped view reads "· 0 in this group".

The owner asked for one governing principle before the cases (2026-11-21: principles before cases).

## Decision

**The principle: every message about a change says what happened to the task, in the person's words, the same before (the drag's hint), after (the toast), and whichever way it was made (a key, a picker, a menu, a drop).**

1. **One wording for a change of a task's value**, from one describer (core's `describeChange`, in `commands/change-words.ts`): the field by the name the person sees, then the value: "Priority → P1", "Priority cleared", "Due date → Fri 27 Nov", "Do date cleared", a tag "+#work" / "−#work", a multi-select option "Context +Home" / "Context −Home", and "into the Inbox", "out of Someday" as now. A property is named by its name (not its key); a built-in field by its name as Settings shows it ("Do date", "Due date", "Deadline"). A message starts with a capital. Several tasks: "3 tasks: Priority → P1".
   It is worded from what the step wrote (its `ChangeSet`, read for the tasks the command acted on), not from what the command meant to do: a toggle says which way it went, and two paths that make the same change say the same. It applies to every step that sets a task's value or its place: P and *Set property…*, the date keys and pickers, the flags, *Tags*, *Move to…* a task and a view (a drop on a view's toast is its step's label, [DROP-09]; its callout too), Indent and Outdent ("Moved under “Plan trip”", as a drag there says), and a drop on a group's heading or between its rows ([TREE-06]). A step's toast is its label, so its undo says the same ("Priority → P1: undone, except 1 task that changed since.", [CMD-46]).
2. **A drop names everything it changed**: the value first, then the place: "Priority → P2 · moved under “Todo app”", "moved to the top level"; a drop that only reorders says "Moved". The value is the one each task holds after the step, its own or one a new parent passes down ([PROP-17]): read before and after, so a value that changed only through the new parent is said, and one written but held the same isn't.
3. **The hint says beforehand what the toast will say after.** Between the rows of a group whose value the dragged task doesn't have, the hint adds the value change after the place: "Nest under “Todo app” · Priority → P2 · move left or right to change depth" (B-161). The hint works out the value the task will hold by the rule the drop writes by (`groupValueAfter`: its own, or what its new parent passes down), so it never promises a value the drop can't give (a task inheriting P1 dropped into "No value" under its P1 parent keeps P1, and the hint says nothing of the value).
4. **A drop that changes nothing says so**, without Undo, and a drop to where a task already is changes nothing, whichever side of the gap it names ("after" the row above or "before" the row below: the block keeps its keys): "Already there: nothing changed." between rows; "Already in P1: nothing changed." on a group's heading; a drop on a view already says "Already in Upcoming" ([DROP-09]).
5. **A new task is named by where it lands**: "New subtask “…”" when it has a parent, else "New task “…”" ([CMD-30]), whichever key made it and however the view is sorted.
6. **A count of none is a word**: "· none in this group" ([UI-10]).
7. **Not in this decision:**
   - A change of a time alone (a date kept, its time changed), and a date property's value with a time, keep their command's words: the toasts don't know the time format setting yet (B-194). A date property's day alone reads as a built-in date's ("Review → Sun 27 Sep").
   - Which rows are tinted or folded when a task is drawn in several groups (B-162, B-172's and B-177's tint): a separate question, not about words.

## Amendment, 2026-11-24: a repeat's moved date

*Accepted (by owner, 2026-11-24, in conversation: "I agree with your recommendation on the repeating tasks toast").* Decision 1's principle ("whichever way it was made") covers the date a repeat moves: *Repeat…* setting a repeat that moves the task's date says it as every change of a value is said, "Repeats every Mon · Do date → Mon 16 Nov", from the one describer, where it said "do moved to Mon 16 Nov"; a date the repeat kept names its field the same way, "Repeats every Sun · Do date Sun 15 Nov" ([UI-104]). The short word ("do") stays for quick entry, where a person types it. *Under the owner's delegation (D185), by decision 1's and 3's principle:* a date the repeat gives a task that had none is a change too, "Do date → Mon 16 Nov"; and the repeat picker's line before it ([UI-102]) says it in the same words, "Do date → Tue 17 Nov", where it said "moves to" or "set to".

## Sync impact

None: only words change. Nothing new is written or read from other devices; the words read the step's own `ChangeSet`.

## Consequences

- One unit: the describer from a `ChangeSet` (core, with unit tests per field kind), the commands' labels, the drops' place and nothing-changed words, the hint's value part, the new task's word, the zero; the spec ([CMD-30], [CMD-46]'s example, [DROP-09], [TREE-06], [UI-10], [UI-19]) and the tests that quote the old words.
- Toasts read a little longer when a drop does two things; that is the point.
