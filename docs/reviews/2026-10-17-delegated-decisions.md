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
