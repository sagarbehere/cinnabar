# Decisions taken under the owner's delegation (2026-10-17)

On 2026-10-17 the owner asked me to finish the 2026-10-16 review's findings on my own: "I normally go with your recommendations, so that's what you should do … make sure your recommendations are based on what is architecturally clean and elegant, rather than less work or quick fixes. No hacks. Document any questions you would have normally asked me, what the answer options are, and which one you picked and why."

Each entry below is a question I would have asked. An ADR written for one says "accepted (by owner's delegation, 2026-10-17)" and points here. The owner reviews them later; any of them can be reopened.

---

## D1. R-60: where plain character order lives

- **Question:** the review proposed exporting `ordinal` from core's `ordering.ts`. `json.ts` (`canonicalJson`) needs it too, and `ordering.ts` imports `tx.ts`, which imports `json.ts`: a module cycle, which the dependency rules refuse.
- **Options:** (a) `ordinal` in filter, its own module `text-order.ts`, the lowest layer every package can import; (b) keep it in `ordering.ts` and leave `canonicalJson` with its own copy; (c) a new core module just for it.
- **Picked (a):** one copy for every package (filter, core, and ui if it ever needs one), no cycle, no exception; filter already holds the other pure value rules. (b) leaves the duplicate the finding is about; (c) puts a pure rule above the layer that could use it.

## D2. R-60: where "No value" goes in a date grouping

- **Question:** [VIEW-18] didn't say where the group of tasks without the date goes; both code paths put it first.
- **Options:** (a) first, as built; (b) last.
- **Picked (a):** it is what every user has seen so far; changing it is a visible design choice for the owner, not part of a refactor. The spec now says it.

## D3. R-94: does an edit check the key too?

- **Question:** the review said `updateProperty` should ask `propertyDefProblem` of the edited definition. That check starts with the key, so editing the name of a property flagged for its key ([PROP-22], editable today) would be refused.
- **Options:** (a) split the check into the key's and the parts', the parts' checking only the parts given, and have an edit ask it of what it writes; (b) the whole check of the edited definition, refusing every edit of a flagged property (or one with a blank name from sync) until that is fixed; (c) keep the two hand-written checks.
- **Picked (a):** each write checks exactly what it stores, through one shared rule per part, so a rule added to a part applies to create, import and edit alike, and an edit never refuses a value it leaves alone; (b) would change [PROP-22]'s behaviour for no gain (my first version checked the rest of the edited definition; the review caught that it refused a chip toggle on a blank-named property), (c) is the finding.

## D4. R-119: the order of a view's sort fields

- **Question:** the editor offered the sort fields in a hand-written order (the dates, then title, status, created, updated, completed). Derived from the catalogue, the order has to come from somewhere.
- **Options:** (a) a `sortRank` on each sortable entry, keeping today's order; (b) "the dates first, then the catalogue's order", which moves "Completed" before "Created" and "Updated"; (c) reorder the catalogue, which also moves fields in the Builder's list.
- **Picked (a):** the order is a presentation choice the owner made and saw; a rank says it once, in the catalogue, without changing what anyone sees. (b) and (c) would change two menus as a side effect of a refactor.
