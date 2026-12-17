// [DATA-68] A name is one line: a task's title, a view's, a sidebar group's or a property's name, an option's label, a
// device's label. Every write stores it so, and every reader reads a stored one so, by this one rule; the app's fields
// flatten as the person types through `flattenLines` too, so what is on screen is what is stored ([UI-68]).

declare const oneLine: unique symbol;
/** [DATA-68] A name made one line by this module's rule: only `oneLineName` and `storedName` make one (`one-line-brand`). */
export type OneLine = string & { readonly [oneLine]: true };

/**
 * [DATA-68] The name columns a write names in its own values (a task's title; a view's, a group's or a property's name),
 * which `Tx`'s writes take only as a `OneLine`: a name written as it was read or typed doesn't compile. A row of values
 * built apart and typed `Row`, and an import's row restored as it is (`upsertKnown`), aren't held by it.
 */
export type NamedRow = { name?: OneLine; title?: OneLine };

/** Each line break (of any kind) or tab in `text`, with the white space around it, as one space; nothing else changed, its ends kept. */
export const flattenLines = (text: string): string => text.replace(/\s*[\t\n\v\f\r\u0085\u2028\u2029]\s*/g, ' ');

/** [DATA-68] A name as it is stored: on one line, its ends trimmed. */
export const oneLineName = (text: string): OneLine => flattenLines(text).trim() as OneLine;

/** [DATA-68] A stored name as every reader reads it: on one line, or '' for what isn't text (lesson 6). */
export const storedName = (v: unknown): OneLine => (typeof v === 'string' ? oneLineName(v) : ('' as OneLine));
