# 119. Filter text has one writer: the Builder edits values through filter

- Status: **accepted (by owner, 2026-10-16, in conversation)**: decision 1 is Q48 of `docs/reviews/2026-10-16-decisions.md` ("filter grows a value-level reader and writer"); decisions 2–5 (the API's shape, the list rule, the pill, the guard) were proposed here and accepted as written, each asked with its exact question. Built (2026-10-16).
- Date: 2026-10-16
- Amends: none (restores [UI-20] "the Builder, Text and SQL tabs can't disagree" and [VIEW-04]; R-57 of the 2026-10-16 review)

## Context

The view editor's Builder edits one condition's value at a time, but `packages/ui/src/logic/builder.ts` writes whole filter text by hand (`conditionText`, its own quoting `quoteIfNeeded`, its own copy of the named ranges) and reads values back by stripping `formatFilter`'s output with regexes (`valueText`). The pill (`filterSummary`, `packages/ui/src/logic/format.ts`) rewrites the whole text with `.replace`, inside quoted strings too. The rule editor reads and writes `today±Nd` itself (`REL_TEXT`, `packages/ui/src/logic/editor.ts`). Run at 85161fa (R-57), five bugs follow:
- the built-in Inbox's filter gives the Builder row `inbox eq "inbox"`, and Save is blocked with "inbox needs yes or no.";
- a value `a=b` or `a<b` is left bare and refused by the parser;
- `C:\dir name` is quoted without escaping its backslash and refused;
- the pill shows `title contains "a & b <= c"` as `title contains "a · b ≤ c"`;
- a quoted value shows its quotes in the Builder's value box.

Filter's own formatter (`packages/filter/src/format.ts`: `word`, `quote`, `relDate`, the bare yes form of [FILT-21]) and its grammar's value rules (`packages/filter/src/grammar.peggy`: `Value`, `RelDate`, `Range`, `Duration`) already get every one of these right.

## Decision

1. **Filter owns every piece of filter text** (Q48). ui writes no filter syntax and reads none by pattern: the Builder builds a `Condition` from filter's value reader and shows filter's value writer.

2. **The value box holds a value, not syntax**. Two functions in `packages/filter/src/format.ts` (the writer) and `packages/filter/src/parse.ts` (the reader):
   - `formatConditionValue(condition, ctx): string`: the value as the box shows it, never quoted: a text as written, an option's label, a duration `1h 30m`, yes/no, a date `2026-10-03` or a relative one as typed (`today+3d`, `tomorrow`), a range (`this_week`, `next 7d`, `past 7d`), a list's items joined by `, `; empty for `is empty` and `is set`.
   - `readConditionValue(ctx, field, op, text)`: `{ ok: true, condition }` or `{ ok: false, error }` with the words the parser uses today. A text field takes the text as written (`a=b`, `C:\dir name` are values, nothing to quote). Every other type reads through the grammar's own value rules, by a new start rule (`BoxValue`: the `Value`, `RelDate` and `Range` alternatives, a bare word, or a list of them), so the box accepts exactly what the filter text accepts for that type. Then `validateFilter` checks the condition, as for a typed filter.
   - Their test: for every condition the arbitraries (`packages/filter/src/arbitraries.ts`) make, `readConditionValue(…, formatConditionValue(c))` gives `c` back.

3. **A list's items are separated by commas**, as today; an item that holds a comma is written in double quotes in the box (`"Smith, J"`), the one quoting the box ever needs, and `formatConditionValue` writes it so.

4. **The pill is a formatter option**: `formatFilter(filter, ctx, { symbols: true })` writes ` · ` for `&`, and `≤`, `≥`, `≠` for the operators, token by token, so a quoted string is never touched. `filterSummary` calls it.

5. **Guard**: a signature `filter-text-surgery` flags `formatFilter(` followed by `.replace(` or `.match(` on one line outside `packages/filter`. The rule editor's `REL_TEXT` and its `today±Nd` writer call `readConditionValue`/`formatConditionValue` for the rule's field, so `editor.ts` has no relative-date pattern of its own.

## Built

- **The value box** (decisions 2–3, this unit's commit): `readConditionValue` (`packages/filter/src/parse.ts`) reads a single text, URL or long text as written (untrimmed); an option, a tag or a status as a word (an `id:"…"` through the grammar); every other type through the start rule `BoxValue` (`Range` or `Value`); a list through `BoxItems` (a quoted string, else the text up to the next comma, each item then read as its type), then `resolveValue` and `validateFilter`, as `parseFilter` does; a syntax error is the parser's own `SyntaxError`. `formatConditionValue` (`packages/filter/src/format.ts`) writes the same forms, an option by its label (by `id:"…"` when two options share it, as `formatFilter` does). Two details beyond decision 3's words, found by the property test: a list item is quoted when it holds a comma, starts with a quote or has spaces at either end (else the box would lose them), and empty text is an empty list for a list operator (`in []`, which the Text tab can write; else such a view would block Save in the Builder, the Inbox's class), so the Builder asks "Enter a value." only for a single value. The grammar's start rules are allowed in `scripts/gen.ts`; `parser.d.ts` types them. `LIST_OPS` (`packages/filter/src/ast.ts`) replaces three copies of the list operators (`validate.ts`, `arbitraries.ts`, and the one this unit first wrote in `parse.ts`). `packages/ui/src/logic/builder.ts` lost `quoteIfNeeded`, `conditionText`, `valueText` and its operator table; the rule editor (`packages/ui/src/logic/editor.ts`) reads a date rule's value through `readConditionValue` and writes a relative one with `formatConditionValue` (`REL_TEXT` gone).
- **The pill** (decision 4): `formatFilter(f, ctx, { symbols: true })` joins `&` as ` · ` and writes `≤ ≥ ≠` from one table of the operators' two spellings (`OP_WORDS`, typed over every operator but the three `written` names, so a new operator doesn't type-check without its words); `filterSummary` calls it. The table took `written` under the complexity limit, and `optionLabel` is the one test of whether an option's label names it alone (`literal` and the box share it): the baseline's complexity counts for `format.ts` (4 → 0) and `editor.ts` (9 → 8) are lowered, the baseline 961 → 956.
- **The guard** (decision 5): signature `filter-text-surgery` in `scripts/arch/signatures.ts`, allowed in `format.ts` and `parse.ts`, at zero; its cases in `scripts/arch/arch.test.ts`. Run on the old code first: it finds 2 of the 4 old surgeries (`valueText`'s two `formatFilter(c, ctx).replace(`); the other two assigned the text to a name first (`valueText`'s single values, the old pill), the one-line form's blind spot.
- **After the review of `7aa03f7`** (four notes): [UI-20] and [VIEW-04] now say what the box takes and what the pill writes (`docs/spec/ui.md`, `docs/spec/views.md`; missed in the first commit, which changed behaviour with only the ADR); `isTextType(type)` (`packages/filter/src/fields.ts`) is the one test of a free-text type, in place of six spelled-out copies (`compile.ts`, `evaluate.ts`, `arbitraries.ts`, two in `parse.ts`, and the writer's list); the rule editor's own real-date check is gone, since a break showed filter's validator already refuses `2026-02-31` (R-02) on the same path; tests for a date rule's `today-2d`, `tomorrow`, a date, and the refusals (`2026-02-31`, `soon`, a range) in `packages/ui/src/logic/editor.test.ts`. `NO_LOC` in `parse.ts` is the location `resolveValue` reports for a box (whose error has no position), not a source location.
- **Found later (2026-10-16):** the property test failed on a random seed (-900314618): a list item `#` read as an empty list, and `x, #` was refused, because the box rules skipped whitespace with the filter text's rule, where `#` followed by a space or the end starts a comment. The box has no comments: `BoxValue` and `BoxItems` skip plain whitespace (`Blank`, `packages/filter/src/grammar.peggy`); a fixed-example test beside the property test (`roundtrip.test.ts`) fails on the old parser. The only other start rule, `Start`, reads filter text, where comments belong.
- **Tests:** [UI-20] in `packages/filter/src/roundtrip.test.ts` (every condition the arbitraries make reads back from its box text, 3000 runs; it found the empty list and the quoting rule) and [VIEW-04] there (the pill's symbols, never in a quoted string); [UI-20] in `packages/ui/src/logic/builder.test.ts` (typed values read through filter, R-57's five bugs: the Inbox, `a=b`, `a<b`, a backslash with a space, a value shown without quotes, and a comma inside a quoted list item). Each fails on the old `builder.ts`; the property fails with the list quoting removed, the pill test with the symbols off.

## Where this lives

`packages/filter/src/format.ts` (`formatConditionValue`, the `symbols` option), `packages/filter/src/parse.ts` and `packages/filter/src/grammar.peggy` (`readConditionValue`, `BoxValue`), `packages/ui/src/logic/builder.ts`, `packages/ui/src/logic/editor.ts`, `packages/ui/src/logic/format.ts` (`filterSummary`), `scripts/arch/signatures.ts`; `docs/architecture.md` §1 (a row: filter text and a condition's value as text).

## Sync impact

None: what is stored doesn't change; the Builder now saves filters it refused before.

## Consequences

- The Inbox, and any view with a bare yes/no condition, can be edited in the Builder again.
- Visible in the view editor: the value box shows no quotes; values with `=`, `<`, a backslash or other symbols are accepted as written; a list item holding a comma needs quotes, as it does today. The pill shows quoted text as written. A CHANGELOG line when built.
- One grammar reads every value, so a grammar change reaches the Builder by itself.

## Revisit if

The Builder needs to edit something that isn't one condition's value (a negation, `under:`, raw SQL): those stay "custom" rows shown as filter text, as today.
