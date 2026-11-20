# 212. Views group by a choice property, such as priority

- Status: **accepted (by owner, 2026-11-19, in conversation)**: OQ-30's four points by their recommendations (decisions 1, 2, 4, 5), then the rest as written ("Yes", with the headings, empty groups hidden, the sort inside each group, the keyboard path, what is left out, and the Mac app rebuilt in the same batch first); to be built during Phase 7's week of use
- Date: 2026-11-19
- Amends: ADR 074 (decision 1, a view's groupings; decision 5, "grouping by a property is not designed yet"), ADR 008 (the view model's grouping)

## Context

The owner, 2026-11-19, from a Todoist user's complaint: they give their tasks priorities P1 to P5 and want one view that shows the tasks in a group per priority, each group in its own order: by a rule (a due date, say) or by hand. Todoist can't.

What Cinnabar does today:
- **The order, yes.** A view sorted by priority, highest first ([PROP-01]: a choice property's options are ordered), keeps tasks that tie in their hand-made order ([VIEW-11]: ties by sibling order), and the sort can take more fields after it (priority, then due date). So "P1 first, and within a priority in my order" is already one view setting.
- **The groups, no.** A view is grouped by nothing, by top-level task or by a built-in date ([VIEW-18], ADR 074). The list comes out in the right order, as one block, with no heading per priority.
- **Reordering by hand, not in that view.** Dragging to reorder, ⌥↑ ⌥↓, is allowed only in a view sorted by hand ([TREE-06], [CMD-09]); a view sorted by priority can't be reordered.

Grouping by the property, with the view sorted by hand or by a rule, closes both: the groups come from the grouping, the order inside each from the sort, and a view sorted by hand allows reordering as it does today, with no change to [TREE-06]. ADR 074 left this open (decision 5) and listed what it would have to settle: the headings, their order, what dragging between groups does, and multi-choice properties (a task in several groups).

What the code has already: core's layout groups any value per row (`display.ts`: `group_value`, `groupedContext` lays each group out on its own in context mode, a parent shown dimmed in each group holding its matching subtasks); `tasks_v` has a column per property, its value as the task inherits it ([PROP-17]); a choice's value is its option's id ([PROP-02]), so renaming an option renames its heading and nothing else; the rename migration already rewrites a view's grouping when a property's key changes ([PROP-06]); a view naming a deleted property needs repair ([PROP-12]).

## Decision

1. **A view may also be grouped by a choice property** (type `select`: priority, or any other one-choice property). The stored grouping keeps its present shape, `{ by: 'field', field: <the property's key> }`, as a sort names a property. Not by a multi-choice property (`multi_select`) or tags (a task would be in several groups), nor by yes/no, text, number or duration: refused as today, with the refusal's words naming what is allowed ("Views can be grouped by top-level task, do date, due date, deadline or a choice property."). OQ-30 (a).
2. **The groups come in the options' order**, highest first ([PROP-01]: P1 above P2), each headed by its option's label, drawn as a date group's heading is (the owner chose it from three rendered looks, 2026-11-20: the option's colour isn't used, a dot before the label and the label in its colour were the others); then the tasks with no value, under "No value", **last** (a sort puts empty values last, [VIEW-11]; date groups keep theirs first, where "no date" means "any day"). OQ-30 (b). A value whose option was deleted (synced from a device that hadn't seen the deletion) reads as no value, as a chip reads it. Only groups that hold a task are shown, as with dates. The heading follows an option renamed or recoloured on another device, at the next refresh.
3. **Inside each group the view's sort orders the tasks**, in context and flat mode alike, as date groups do: sorted by hand, the tasks keep their sibling order and can be reordered within their group ([TREE-06], [CMD-09] unchanged); sorted by fields, by those fields. A task's group is its value as it inherits it ([PROP-17]): a subtask with no priority of its own, under a P1 task whose priority is inherited, is in P1; in context mode a parent is shown, dimmed, in each group that holds a matching subtask of it ([FILT-14], as for dates).
4. **A drop into another group sets the task's own value to that group's** (OQ-30 (c)): a drag that ends among another group's rows sets the property on the task (its own value, overriding an inherited one, as [INV-26] does), and, sorted by hand, also places it where it was dropped; dropped under "No value", the property is cleared. One step, undone in one ([DROP-10]); the toast says the change ("priority → P2 · Undo", [DROP-09]'s words). Several tasks dropped together each take the value ([DROP-11]). A drop within the task's own group changes no value. Date groups are unchanged by this ADR: a drop there still only moves or reparents ([TREE-06]); whether they should follow is its own question, if wanted.
5. **A new task made in a group takes the group's value** (OQ-30 (d)): the entry row opened inside a group (`N` on a task there, `⇧Enter` after one) makes a task with that group's value, as a drop there would; the entry row opened at the end of the list or with nothing selected goes where the view's rules put it ([CMD-29]), its group the value they give it.
6. **Every path, a keyboard one included.** Moving a task to another group by keyboard is setting the property (`P` for the property set with P, [PROP-23]; the property's picker otherwise), which already exists; the drop is the pointer's and the finger's way to the same change ([UI-26]'s long press lifts a row on the phone). Nothing new is needed for ADR 173's rule.
7. **The view editor's group picker lists the choice properties** after the dates, by their names; the filter pill says "by priority" as it says "by due date" ([UI-45]'s form, in lower case).
8. **Kept out:** a hand-made order per view (manual order stays one order per parent, shared by every view: within P1, "my order" is the tasks' order everywhere); grouping by two fields; a Board layout (ADR 008), which this makes easier, built later if wanted.

## Where this lives

- **Core, the decisions** (`packages/core/src/grouping.ts`, the owner of [VIEW-18]): `GroupBy` widens to `{ by: 'field'; field: DateField } | { by: 'property'; key: PropKey }` (or one `field` with its kind: decided by the type tests first, ADR 138's way), `groupingOf` takes the schema to tell a choice property from any other key, `groupingProblems` its new words; the group order (`groupOrder` in `display.ts`, today text order for dates) asks the option's rank (`__rank`, as the sort does) for a property; the group's value for a row (`groupValueOf`, `query.ts`) reads the property's column. The drop's value change through the task's own writer (`writeRuleChanges`'s path, [DROP-01]); the entry row's group value beside `newTaskPlace` (`into-view.ts`).
- **UI** (`packages/ui/src/logic` and components): the heading (the option's label, as a date's heading), the picker's options (`groupOption`/`groupingOfOption`, `editor.ts`), the drop's target group.
- **The app** (`apps/app/src/state/loading.ts`): passes the grouping and the schema; no decision of its own.
- **Spec:** [VIEW-18] amended (what may group, the order, "No value" last for a property); [TREE-06] gains the drop across groups; [CMD-29] the entry row's value in a group; [UI-21] the picker; [UI-43] "Only date groups have headings" becomes date and property groups. A new [VIEW-22] for decision 4's drop if [TREE-06] would grow too long.
- **An independent tester** (the owner, 2026-11-19): once built, a fresh agent that hasn't seen the build tries grouping and sorting in the running app, not only against the spec but against what a person would reasonably expect of the feature (renaming, reordering and deleting options; inherited values; context and flat mode; undo; filters and the quick filter over a grouped view; the phone's arrangement; 10,000 tasks); what it finds is fixed or put to the owner before the feature is called done.
- **Tests:** core's grouping, order, inheritance and repair cases at the owning layer ([VIEW-18]); the drop's value change on two replicas (`tests/sync/operations.test.ts`, §4 rule 10: two devices dropping the same task into different groups, the later write winning, column by column); one end-to-end test by keyboard and one by drag; a story for the heading, in light and dark.
- Existing tests naming [VIEW-18] keep their cases (a grouping by `title` is still refused; by `priority` becomes allowed, so `views.test.ts`'s refusal of `priority` changes to a refusal of a multi-choice property: searched with `git grep -n 'VIEW-18'` when built).

## Sync impact

The grouping is part of a view's display settings, an owner-approved whole value ([§4 rule 2](../architecture.md), ADR 084 decision 2): unchanged. A drop into a group writes the task's own value of the property, one `task_prop` row, as setting it by `P` does; a drop sorted by hand also writes `order_key` (and `parent_id`), together as today (§4 rule 6). No new column or table.

**A device on an older version** reads a view grouped by a property as needing repair (ADR 074 decision 3): shown ungrouped, and saving it in that device's view editor writes the old groupings' "none" over it. So the Mac app, not rebuilt since 2026-11-15, is rebuilt with the same build before such a view is made, and the web app and the iPhone app are deployed together, as each batch is (`docs/runbooks.md`).

## Consequences

- The Todoist user's view: grouped by priority, sorted by hand, or by due date then by hand. The same for any other choice property (an area, a status of the person's own, an energy level).
- The heading's design: three rendered looks shown to the owner, who chose the date heading's (2026-11-20).
- About three units: core's grouping and order with the repair (spec first); the headings and the picker; the drop across groups and the entry row's value, with the two-replica test.

## As built

- **Unit 1, the grouping, its order and its headings** (2026-11-20): the stored grouping keeps its shape; `GroupBy`'s field is a date or a `PropKey`, and `groupingOf` takes the schema, so every reader passes it (the type made each caller change: `viewInputOf`, `viewRepairPatch`, the editor's draft, the pill, the sidebar's and Settings' summaries). The layout reads `ListGrouping` (a date, or a property with its option ids): `groupColumns` reads the property's `tasks_v` column (its value as inherited), `groupValueOf` reads an option the property no longer has as none, `groupOrderOf` orders a property's groups by option with none last (dates keep `dateGroupOrder`, none first). Headings: the option's label, drawn as a date heading (the owner's look A). The picker's value for a property is `property:<key>`, so no key reads as a date or `root`. Decisions 4 and 5 (a drop and a new task taking a group's value) are unit 3; until then a task made in a property group lands where its own value puts it.

## Revisit if

A multi-choice property or tags are wanted as groups (a task in several), date groups should take a drop's value too, or a Board layout is built.
