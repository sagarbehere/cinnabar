# Decisions taken under the owner's delegation (2026-10-20)

On 2026-10-20 the owner asked me to work through the 2026-10-20 architecture review's Phase 4 findings on my own: "Proceed on your own from here until the 77 architecture review items are addressed. Go with your recommendations, log them as needed for me to review later."

Each entry below is a question I would have asked: the options, the one picked and why. The answers already recorded in `docs/reviews/2026-10-20-decisions.md` (Q68–Q90, Q97) stand; entries here are only what they don't settle. An ADR written for one says "accepted (by owner's delegation, 2026-10-20)" and points here. Any of them can be reopened.

Asked and answered in conversation before the delegation (not repeated below): ADR 157's provisional re-plan, narrowed to forward only (review F3 of ba4b89b); R-171's planner predicting with the new parent's values (ADR 158).

---

## D1. R-171: what the prediction says a cleared inherited field shows

- **Question:** ADR 158 as first drafted kept [INV-26]'s reading of `clear` (a cleared inherited field reads as empty), which I had told the owner was cautious rather than wrong. Building R-171's property test showed it is wrong for a negated test: removing the last inherited option, or clearing `inbox` under an Inbox branch, predicts "no value" while the task goes on showing what its parent passes down ([DATA-40], [DATA-31]), so `!inbox` or "doesn't have Laptop" is reported as working and the drop leaves the task outside the view.
- **Options:** (a) the prediction shows what the parent passes down for a field the changes leave without an own value (the same lookup ADR 158 adds for moves); (b) keep the empty reading and exclude such cases from the property test.
- **Picked (a):** it is the same class as R-171 (prediction and write disagreeing on inheritance), the lookup makes it exact at no extra cost, and (b) would leave a known data-placement bug behind a test exclusion. ADR 158 decision 6 and [INV-26] say so.

## D2. R-171/R-172: where the writers read what a parent passes down

- **Question:** the planner needs what a child of a task inherits synchronously (the drag preview), so `loadSchema` builds a lookup. Should the writers (`applyChangesTx`, `createTaskInViewTx`, `newTaskValues`) use it too?
- **Options:** (a) the writers read the parent's row from `tasks_v` when they write (`passedDown`), the lookup serving only the prediction; (b) the writers use the schema's lookup.
- **Picked (a):** a schema can be older than the step (loaded before the parent was created or changed; a test did exactly that), and a stale preview costs a wrong preview while a stale write costs data. Both read `tasks_v`'s rule; the property test holds the prediction (lookup) to the write (`tasks_v`).

## D3. R-127: how far `property-command-by-key` reaches

- **Question:** the finding's step 5 widens the signature (a `key: string` in a property command's arguments) to every file under `commands/` and to ui's `components/**`. In ui, the pattern meets a dozen `key: string` that aren't a property's identity: list rows' keys (`TaskList.vue`) and chip keys, which a view stores by key on purpose (ADR 100).
- **Options:** (a) widen to every file under `commands/` only, and let the type guard ui (`PropertyField.id: PropId`, `set-property`'s `PropId`, `PropertyArgs`'s `PropId`: a key no longer compiles there); (b) widen to ui as well and write a reasoned exception for each row key and chip key; (c) a narrower pattern for ui.
- **Picked (a):** the type is the stronger guard (rule 4's order) and is where the finding says it should be; (b) would add a dozen exceptions to a rule that is wrong for them (three exceptions mean the rule should change, §7); (c) would be a pattern built for one form (lesson 8).
