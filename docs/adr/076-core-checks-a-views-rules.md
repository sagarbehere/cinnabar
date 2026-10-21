# 076. Core checks a view's rules; one way to change a view

- Status: accepted. Decisions 1–3 by owner, 2026-10-01, in conversation: R-18's recommendation in `docs/reviews/2026-10-01-architecture-review.md`, as decided in `docs/reviews/2026-10-01-decisions.md` (core, not the UI, validates views; one write path for views). Decision 4 by owner, 2026-10-11, in conversation (needs repair, chosen over failing on use).
- Date: 2026-10-11
- Amends: [DROP-06] (invalid rules are rejected when the view is saved)

## Context

A view's add rules (`drop_rules`, [DROP-06]) are checked only by the view editor (R-18):
- `ruleActionsFor` (`packages/ui/src/logic/editor.ts`) is the only place an action is checked against the field's type, and `ruleFromRow` is the only place a value is checked.
- Core's `viewProblems` (`packages/core/src/views.ts`), which `createViewTx` and `updateViewTx` apply, checks only that a rule's field exists.

So anything else that writes a view can store a rule that fails on every drop or every new task, with a `CoreError` thrown at that moment instead of when the view was saved: `do_date set 2026-02-31`, `tags set x`, `priority set <an option id that doesn't exist>`. That includes the Phase 4 agent (`create_view`, [AGENT-03]), an import, and sync from another version.

Separately, the command `view.setFilter` (`packages/core/src/commands/defaults.ts`) writes a view's filter straight into the row, with none of the view checks ([FILT-01], [FILT-18], [PROP-12]). Nothing in the app runs it; only a test does.

## Decision

1. **Core owns what a rule may be.** `packages/core/src/drop-rules.ts` gets:
   - `ruleActions(type)`: which actions each field type allows. The table is today's `ruleActionsFor`, unchanged: tags and multi-select take add, remove and clear; status takes set; yes/no takes set and clear; every other type takes set, set if empty and clear. It also gets `ruleFields(schema)`: the fields a rule may change, which are the settable built-ins other than the parent and the time, and every property.
   - `ruleProblem(schema, rule)`: why a rule can't be stored, or null. It checks:
     - the field is one a rule may change;
     - the action is one its type allows;
     - `clear` has no value, and every other action has one;
     - the value: for a date, an ISO date or a relative date (`isRelDate`, filter's, which the filter validator uses too: a named one or a whole `{ offsetDays }`); for everything else, `literalProblem`: open or done for status, an option's id for select and multi-select, a normalised tag for tags.
   
   Its words are core's own for a value that doesn't fit ("Do date needs a date (YYYY-MM-DD).", as `literalProblem` words it elsewhere). The editor's words for text it can't read ("Use a date (2026-10-01), today, …") stay the editor's, because the editor reads the text. (Since 2026-10-21, Q71 and R-133: a date says "or a relative date" too, and the editor's own date and status words went: text it can't read as a date or a status gets core's sentence, "Do date needs a date (YYYY-MM-DD) or a relative date.") A tag rule is checked as a stored tag (normalised). The one-word rule ([DATA-38]) stays where the tag is added, because only there is it known whether the tag already exists.
2. **Saving a view checks its rules.** `viewProblems` adds `ruleProblem` for each rule, so `createViewTx` and `updateViewTx` reject a view with an invalid rule, with that rule's problem. The editor keeps its own reading of what is typed into a rule's box (`ruleFromRow`, text → value). It asks core's `ruleActions` for the actions it offers and core's `ruleProblem` for whether the parsed rule may be stored, so the editor and core can't disagree.
3. **One way to change a view.** `view.setFilter` is deleted. A view's filter is changed through `updateViewTx`, like everything else about a view. No test ran the command; only the palette's list of hidden commands named it.
4. **A stored view with an invalid rule needs repair** ([PROP-12], [PROP-18]), with the rule's problem as the reason. Such a view can only come from sync with another version, an import or an older database. This is the same treatment ADR 074 gives a stored view with a grouping it doesn't allow:
   - its sidebar row gets the red dot, with the rule's problem in the tooltip, and has no count (built-in views too: until now the sidebar gave built-ins no dot, and every other view a fixed "it refers to a property that was deleted", which was wrong for ADR 074's groupings as well);
   - it isn't a drop target or a "Move to…" destination;
   - its list shows nothing until it is repaired, although its filter is fine;
   - the editor opens it and shows the problem under its rules;
   - fixing or removing the rule and saving repairs it.

   The cost: a view whose filter is fine shows an empty list because of a rule that matters only when adding. The alternative is to keep showing the view normally and fail only when a rule is used, as today: a drop or a new task shows a toast with the rule's problem. That disturbs less, but a view that fails every time something is added to it says so only after the fact. It is also the only kind of stored view problem that wouldn't need repair.

### What makes each rule true

- Decision 1: `ruleActions`, `ruleFields`, `ruleProblem`, `ruleProblems` and `ruleActionLabel` in `packages/core/src/drop-rules.ts`. `ruleProblem` asks `literalProblem` (`packages/filter/src/literals.ts`) for every value but a relative date, which `isRelDate` (`packages/filter/src/ast.ts`, shared with the filter validator, review F1) checks, so a rule's value is checked like any other stored value. `packages/ui/src/logic/editor.ts` keeps only the reading of typed text (`ruleFromRow`, which ends every rule in core's `ruleProblem`) and the rows (`ruleRow`). `ViewEditor.vue` offers the actions and fields core gives.
- Decision 2: `viewProblems` (`packages/core/src/views.ts`) adds `ruleProblems`, so `createViewTx`, `updateViewTx`, `viewNeedsRepair` and the agent's tools (Phase 4) all apply it.
- Decision 3: `view.setFilter` is gone from `packages/core/src/commands/defaults.ts`. The only command that writes a view is `view.save`, through `createViewTx`/`updateViewTx`.
- Decision 4: through `viewNeedsRepair` ([PROP-18]: no count, not a drop target, an empty list). The sidebar's tooltip is the view's first problem (`viewProblems(s, v)[0]` in `apps/app/src/store.ts`; `SidebarLink.vue` shows the dot only with a reason), for built-in and other views alike.
- Tests: `packages/core/src/drop-rules.test.ts` ([DROP-06]): the table; eight rules that don't fit, each with its problem; creating and saving with each fails; every built-in view and a set of fitting rules pass; a stored bad rule needs repair with its problem. The editor's reading stays in `packages/ui/src/logic/editor.test.ts`. The tooltip is checked in `tests/e2e/complete-subtasks.spec.ts` ([VIEW-17]).

## Sync impact

None on stored data: nothing is rewritten. With decision 4, a view synced from another version with a rule this version can't apply needs repair, instead of failing on each drop.

## Consequences

- The agent's `create_view` and `update_view` (Phase 4) get the same checks as the editor, through core.
- `docs/architecture.md` §1: the "What a view's drop and add rules do" row gains `ruleActions`, `ruleFields` and `ruleProblem`.
- Spec: [DROP-06] gains "A view whose rule doesn't fit its field (an action its type doesn't take, or a value it can't hold) can't be saved". With decision 4 it also gains "a stored one needs repair ([PROP-12])".
- Tests: [DROP-06] in `packages/core/src/drop-rules.test.ts`. `createViewTx` and `updateViewTx` reject `tags set x`, `do_date set 2026-02-31`, `priority set <unknown id>` and `status set_if_empty open`, and accept every built-in view's rules. With decision 4, a stored one (written directly, as sync would write it) needs repair with the rule's problem. The editor's tests (`packages/ui/src/logic/editor.test.ts`) keep the words.

## Revisit if

Rules gain new actions or value kinds (times of day, ADR 035): extend `ruleProblem` and its table, never the editor alone.
