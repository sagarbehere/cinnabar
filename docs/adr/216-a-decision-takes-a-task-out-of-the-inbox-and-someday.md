# 216. A decision about a task takes it out of the Inbox for good; a do date and Someday exclude each other

- Status: **accepted (by owner, 2026-11-21, in conversation: "let's do all three")**, after the owner found that a task moved out of the Inbox keeps its flag; amended the same day by the owner's answers to R-511 and R-512 (*Amendment*, below)
- Date: 2026-11-21
- Amends: ADR 020 (a task leaving the Inbox through its fields only, the flag kept, so that removing the date brings it back; a drag to Anytime leaving an Inbox task as it is)

## Context

The Inbox is a flag, `inbox` (ADR 019, [DATA-28]), inherited by subtasks (ADR 020). Since ADR 020 a task leaves the Inbox *view* through its fields: a do date, a tag or Someday takes it out of the view's filter (`open & inbox & no do & no tags & !someday`), while its flag stays on. Removing the date again brings it back to the Inbox, "because nothing was decided about it after all". Dragging an Inbox task to Anytime changes nothing ([DROP-05]: it already matches Anytime). The flag goes only with *Mark processed* ([CMD-18]) or a move under a parent that isn't in the Inbox ([TREE-15]).

In use (the owner, 2026-11-21): a task dragged or moved out of the Inbox keeps the flag, which reads wrong. The person decided about it, yet it still counts as unprocessed, *Mark processed* is offered on it in Today (ADR 195), and it comes back to the Inbox if its date is ever cleared. Someday has the same gap: a Someday task dropped on Today gets today's date and keeps `someday`, so it shows in both Today and Someday (Today's only rule sets the do date).

ADR 020 replaced ADR 019's per-task processing rules because flags set and cleared task by task broke subtrees: a parent dropped on the Inbox left its subtasks unflagged, and clearing on the way out had to walk the subtree. Inheritance fixed that, and stays: each rule below writes only the moved or edited task's own value, and its subtasks follow by inheritance.

## Decision

1. **A move processes a task.** A drop or *Move to…* onto a view sets the task's own `inbox` to no when its effective `inbox` is yes, unless the view's effective rules ([DROP-03]: explicit and inferred) set `inbox` to yes (the Inbox; a view of the person's own that requires `inbox`). This holds when the task already matches the view: an Inbox task dropped on Anytime is processed and leaves the Inbox, where [DROP-05] made that drop a no-op. Moves among the Inbox's own tasks change nothing.
2. **A decision about a task processes it.** A change that gives a task a do date, adds a tag or sets Someday also sets its own `inbox` to no when its effective `inbox` is yes, whichever way it is made: the side pane, the pickers and chips, the palette, quick entry and the entry row (a task created with a do date or a tag is created processed), a drop's rules, inversion, the agent. The flag then means one thing: not looked at since it was captured. Clearing the date or the last tag later leaves the task processed, in Anytime. Undo reverts the flag with the change that set it, so a decision undone at once puts the task back in the Inbox.
3. **A do date and Someday exclude each other.** A change that gives a task a do date sets its own `someday` to no when its effective `someday` is yes; a change that sets Someday clears its own do date (the date with its time, as a date group moves whole, ADR 200 decision 2), as dropping on Someday already does. A task is never in both Today or Upcoming and Someday.
4. **What isn't a decision:** an import, which restores the file as it is ([VIEW-13]); a done copy, which keeps the occurrence as it was ([DATA-57]); a series moving forward, which re-dates a task already decided ([DATA-17]); a repair (`maintenance()`). These write fields without the rules above.
5. **In the same step, as one change.** The extra writes are the same operation's: written with the change, signed as it is, listed in a drop's toast ([DROP-09]: `inbox → no`, `someday → no`), undone by the same Undo ([DROP-10]). Only the changed columns are written (§4 rule 1), and the task's own value only, so its subtasks follow by inheritance.
6. **One owner, in core.** One function decides the extra writes from what a step changes, called wherever core writes a do date, a tag or `someday` and in the drop path, so no entry point can skip it; its unit tests walk each entry point and each exception.
7. **Existing data is left as it is.** A task that carries the flag beside a do date or a tag today is processed by its next decision or *Mark processed*, which ADR 195 still offers on it; nothing is written at start-up (§4 rule 4).

## Amendment (2026-11-21): one action asking for both; own values only

The scoped review of 2026-11-21 (R-511, R-512) found two cases the decisions above didn't settle. The owner chose, in conversation (the options as put to him: "Explicit wins, Inbox row too"; "Own values only"):

1. **An explicit Inbox in the same action wins over its decision** (R-511). When one action both asks for the Inbox and gives the task a do date, a tag or Someday, the task keeps `inbox` yes: `/inbox` typed in quick entry or the entry row, *Inbox: yes* in the palette, the agent's `create_task` with `inbox` yes, and a drop, *Move to…* or new task in a view whose filter requires `inbox`: a view of the person's own such as `inbox & #work` (see point 7). All tasks' rule `inbox → yes`, which only fills in new tasks in a view that requires nothing ([DROP-12]), is a default, not a request: a date or a tag typed there processes the new task. The same holds for decision 3: one action that sets both Someday and a do date (`/someday` typed with a date, a view of one's own requiring both) keeps both, as both were asked for; the exclusion applies when one is set by itself on a task that has the other.
2. **Decisions 2 and 3 are about a task's own values** (R-512). Setting Someday on a parent clears the parent's own do date only: a dated subtask under a Someday parent keeps its date, so it shows in Today or Upcoming as well as under its parent in Someday. A task moved under an Inbox task takes the branch's `inbox` as [TREE-15] says, whatever its dates: inheritance is unchanged.
3. **Decision 5's toast** words the processing as the app already does: "out of the Inbox" (`toasts.ts`), and Someday's as "out of Someday", not `inbox → no`.
4. **Decision 6, where the rule lives** (R-513): applied where each operation is written, never inside the shared write helpers (`dateGroup`, `addTagRowTx`), which also serve the exempt cases (a series' advance, a repair, a tag renamed or merged); the flags a move writes keep their owners (`move-flags.ts`, `ruled-flags.ts`); the test of every entry point is built from the operations `tests/sync/operations.test.ts` lists, not a list kept by hand. A tag renamed or merged is not a decision (decision 4's list gains it).

5. **A repeat that gives a task its do date is a decision** (OQ-33, the owner the same day: "Yes, a repeat processes it"): setting a repeat on a task with no do date of its own, or typing one on a new task or in a row edit, dates its anchor, and processes an Inbox task and takes a Someday one out of Someday (decisions 2 and 3), as any do date given does. A series moving forward stays no decision (decision 4).

6. **Two loose ends** (OQ-34, the owner the same day): (a) a task typed in a view that can't hold tasks ([CMD-20]) and created processed (typed with a do date, a tag or a repeat) gets a toast naming where it went, as other new-task toasts do ("Added to Upcoming: <View> can't hold new tasks"), not "Added to Inbox"; (b) a repeat that moves a do date the task already has is a decision too: any do date given or changed, by hand or by a repeat, is one.

7. **One check, no special entry row** (the owner the same day, after asking whether the rule had become a list of exceptions: "Yes, make that change"): point 1's "so 'Buy milk #errand' typed in the Inbox's entry row stays flagged" is withdrawn. Whether a view asks for the Inbox or Someday is decided by one check, on the task as the action leaves it: a decision's change is not written when the task fits the view without it and wouldn't with it, so what deciding writes never takes a task out of the view it was put in. A task typed with a tag or a date in the Inbox can't stay there, so it is processed like any other; a view of the person's own that needs the flag keeps it; All tasks' rule, which no task needs to fit it, is a default. Explicit requests in the same action (`/inbox`, `/someday`, *Inbox: yes*, the agent's `inbox` yes) still win.

## Where this lives

Core: the rule's one function, beside the task writes (`packages/core/src/tasks.ts`, `task-tags.ts`, `task-values.ts`) and the drop (`into-view.ts`); its row in `docs/owners.md`. Spec: [VIEW-12] rewritten (how a task leaves the Inbox), [DROP-05] (the exception for a drop that processes), [DATA-28] (what the flag means), new [DATA-] IDs for decisions 1–4, [CMD-18] and [TREE-15] checked against the new wording, [AGENT-10] (the agent's creation follows decision 2). Tests: the tests naming [VIEW-12], [DROP-05] and [TREE-15] (`git grep -n '\[VIEW-12\]'`), changed with the spec; new unit tests per entry point; a two-replica test for the new writes (§4 rule 10).

## Sync impact

The new writes are `inbox` and `someday` on the task changed (and `do_date` with its time for decision 3), from the device making the change, in the same step. Each is a whole column merged by the later write, as today. Two devices deciding about the same task offline both write no, which agree. A device setting `inbox` to yes while another gives the task a date: the later write wins for each column, as for any two edits of one field; nothing reads one column and writes another back.

## Consequences

- The Inbox empties as tasks are dealt with, by any route, and stays empty of them; Undo is the way back.
- Removing a date no longer returns a task to the Inbox: the safety net ADR 020 chose is gone, by the owner's choice.
- A Someday task given a date leaves Someday; a dated task put in Someday loses its date.
- *Mark processed* remains for a task that belongs in Anytime as it is.

## Revisit if

Tasks given a decision by mistake are lost from sight because they no longer return to the Inbox.
