# 227. One case rule in filters

- Status: accepted (by owner, 2026-11-23, in conversation: decision 4, "ASCII now, Unicode later"; decisions 1–3 the filter language review's recommendation (d), taken by the owner 2026-11-22, their details by owner's delegation, 2026-10-20)
- Date: 2026-11-23

## Context

The filter language review (`docs/reviews/2026-11-22-filter-language-review.md`, *Ergonomics* and gaps 3 and 5) found four case rules where a person expects one:
- **Keywords** are case-sensitive: `Open`, `TODAY`, `Has due` are parse errors (the grammar's literals; only yes/no, day names and option labels read in any case).
- **Option labels** read in any case already ([PROP-20]'s `findOption`), and two options of one property can't differ only by case ([PROP-02]).
- **Tags** are stored lowercase and typed ones are lowered ([DATA-08]), by JavaScript's `toLowerCase`, which is Unicode's.
- **Text**: `contains` ignores case, but only ASCII (SQLite's `lower()`; the evaluator copies it, `asciiLower`), so "über" misses "Über"; `=`, `!=` and `in` on text are case-sensitive.

## Decision

The principle: **what a person types to name something in the language, or to match text, matches whatever its case; what SQL says is SQL's.**

1. **The language's own words read in any case**: keywords (`open`, `has`, `in`, `within`, `contains`, `not`, `under`, `sql`, `id`), calendar words ([FILT-26]), `now`, yes/no, field names and property keys (keys are lowercase, [DATA-26], so `Priority` names `priority`). They are written back as now (lowercase). A key can't differ from a keyword only by case, as [DATA-26] already reserves the keywords and keys are lowercase.
2. **Values picked from a set match in any case**: options as now; statuses too (`status = Open`, which needed lowercase before); a tag typed `#Über` is `über` (Unicode lowercase, as stored). A one-word relative date (`Today`, `Now`, a day's name) is the word typed for a field whose values are words (an option named *Today*, a tag, text), as a day's name already was ([FILT-26]).
3. **Text matches ignoring case**: `=`, `!=`, `in` and `contains` on a text field (title, notes, a text or URL property) compare case-folded text, so `title = "buy milk"` finds "Buy milk". Folding is ASCII's (decision 4): "Über" and "über" still differ, and the spec and Help say so. `sql:"…"` is SQLite's own.
4. **ASCII now, Unicode later** (the owner's choice of two): SQLite's `lower()`, which folds A–Z only, and the evaluator's `asciiLower`, as `contains` does today; nothing new in the storage layer. Unicode folding (a `fold()` function registered on every SQLite connection, wrapping Evolu's driver) can come later and changes no stored data.

## Sync impact

None: nothing stored changes; filters are read as before (a stored filter's keywords were already lowercase).

## Consequences

- Text `=` and `in` find more than before (case-only differences); a saved view that relied on case-sensitivity, unlikely, lists more.
- A known gap for non-English text, written down; closing it later is a change to the compiler and the databases' setup, not to the data.

## Revisit if

Accent-insensitive matching ("uber" finding "über") is wanted: that is collation, not case.
