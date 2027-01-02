# 268. Dates at the start of quick entry

- Status: **accepted (by owner, 2027-01-02, in conversation: "Yes. Do it.")**. Decisions 3 and 4 (what else names no day, a small word left to the title) are the author's, under the owner's delegation (D222).
- Date: 2027-01-02
- Amends: ADR 039 (point 3: plain words count only at the end), ADR 204 (decision 19: a repeat at the end), ADR 041 (Help's *Creating tasks*); [CMD-36], [CMD-38], [CMD-39], [CMD-41], [CMD-60], [UI-71]

## Context

Users type "tomorrow, buy milk". While "tomorrow" is all there is, it is at the end, so it is tinted; the next word makes it title text and the tint goes. In Today the task then gets today's date from the view. It looks understood and is scheduled wrong.

ADR 039 read plain dates only at the end so that "Pay May rent" stays a title. Dates at the start carry more of that risk than dates at the end, as English puts describing words first ("Sunday roast", "Friday drinks"). Three rules were weighed:

- (a) keep the rule and say so under the row;
- (b) read the start as the end is read;
- (c) as (b), but a weekday or month alone needs a comma after it.

The owner chose (b) over (c): people can't be relied on to punctuate, so (c) would leave "friday call Mom" failing as it does today. A word wrongly read is tinted, named on the summary line, and one click from being kept ([CMD-41]).

## Decision

1. **Dates and repeats are read at the start of the text too**, piece by piece while each is recognised: a date phrase (the do date), `due <date>`, `deadline <date>`, a repeat starting with `every`, each with its time. A comma, colon or dash after one goes with it ("tomorrow: buy milk", "tomorrow - buy milk"; the owner, 2027-01-02) and is never needed. Nothing else is read there: property names, `tag`, `inbox` and `someday` stay the end's ("Inbox cleanup" is a title). In the middle, plain words stay title text.
2. **A month alone stays title text at the start** ("May rent", "March invoices"; with a year too): it names no day, so the app would invent one. A month with a day is read ("may 5 pay rent"). After `due` or `deadline`, and at the end, a month reads as before.
3. **Other words that name no day stay title text at the start**, for the same reason: a length of time ("3 days of meals", "3d printer filament"), a period ("this month invoices", "next year plans", "Weekend bag") and a part of the day alone ("Morning run"). "In 3 days", "next week", "next month", "this weekend" and "this evening" say when to do something, and are read. So is a fraction title text there ("1/2 cup sugar"; the owner, 2027-01-02): a day and month as `3/4` is read at the end, with its year or the weekday it falls on ("mon 10/12"), or after `due` or `/do`. So is a span of days ("Monday - Friday schedule"), which names more than one; after `due` or `deadline` its first day is read, as at the end.
4. **A date read forward doesn't take a small word after it:** in "Friday at Bob's", "at" is the title's. The same for a date after its marker, which took it until now ("/do fri at the gym" lost its "at"), and for a repeat ("every mon 5pm at the gym").
5. **A field written twice:** the rightmost counts, as [CMD-40] says, so a date at the end wins over one at the start, which stays title text. Within the start, the first counts: a second is title text and stops the reading there ("/do fri sunday roast", "tomorrow sun cream").
6. **One parser, everywhere it reads:** a new task, a row edit's typed text ([CMD-44]), the phone's sheet, the agent's `line` ([AGENT-10]).

## Where this lives

Quick entry's row in `docs/owners.md`: the reading in `packages/core/src/quick-end-pieces.ts` (the plain words at either end), the two exceptions in `packages/core/src/dates.ts`, which reads dates. Tests that held the old rule ("Tomorrow call mum", "every mon is laundry day") now hold this one.

## Sync impact

None: it changes which fields a typed line sets, not how they are written.

## Consequences

- "tomorrow buy milk", "friday call Mom", "every mon take out trash" do what they say.
- A title that starts with a day loses it unless kept as text: "Sunday roast", "sun cream", "Every day counts".
- "tomorrow at 4 call Mom" is tomorrow's, its title "at 4 call Mom": a bare hour still isn't a time ([CMD-21]).

## Revisit if

People report titles losing their first word more than they reported dates missed.
