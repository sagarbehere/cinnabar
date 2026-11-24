// ADR 229 decision 1: one wording for a change of a task's value, whoever made the change (a step's toast, a drop's hint
// and callout, a repeat's moved date): the field by the name people see, then the value, "Do date → Sun 27 Sep".
import { BUILTIN_FIELDS, formatDayDate, isIsoDate, ordinal, type Change } from '@cinnabar/filter';
import { quotedTitle } from '../title-text';
import type { ToastWords } from './toast-words';

/** ADR 229 decision 1: a field set to a value, as every message says it, before and after: "Do date → Sun 27 Sep". */
export const valueSetText = (field: string, value: string): string => `${field} → ${value}`;

/** A change that sets a value: "Do date → Sun 27 Sep", "Priority → P1", "moved under “Todo app”". */
function describeSet(c: Extract<Change, { action: 'set' }>, field: string, words: ToastWords): string {
  if (c.field === 'parent_id') {
    const title = words.titleOf(String(c.value));
    return `moved under ${title === undefined ? 'a task' : quotedTitle(title)}`; // a task not read names none, never a word quoted as its title
  }
  const value = isIsoDate(c.value)
    ? formatDayDate(c.value, words.clock.today())
    : (words.valueText(c.field, c.value) ?? String(c.value));
  return valueSetText(field, value);
}

function describeChange(c: Change, words: ToastWords): string {
  const field = words.nameOf(c.field); // ADR 229: by the name people see, a property's or a built-in field's
  if (c.field === 'inbox') return c.action === 'set' && c.value === true ? 'into the Inbox' : 'out of the Inbox';
  if (c.field === 'someday' && c.action === 'set' && c.value === false) return 'out of Someday'; // [DATA-64] ADR 216's amendment
  if (c.action === 'clear') return c.field === 'parent_id' ? 'moved to the top level' : `${field} cleared`;
  const sign = c.action === 'add' ? '+' : '−';
  if (c.field === 'tags') return `${sign}#${c.value}`;
  if (c.action === 'set') return describeSet(c, field, words);
  return `${field} ${sign}${words.valueText(c.field, c.value) ?? c.value}`;
}

/** ADR 229: a message starts with a capital, whatever its first change's words ("into the Inbox"). */
export const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * ADR 229: one order for every list of changes, whoever made it (a drop's plan, a step's rows): the built-in fields in the
 * catalogue's order, then the properties by key, the place last ("Priority → P2 · moved under “Todo app”").
 */
const rank = (field: string): number => {
  if (field === 'parent_id') return Number.MAX_SAFE_INTEGER;
  const builtin = BUILTIN_FIELDS.findIndex((f) => f.name === field);
  return builtin >= 0 ? builtin : BUILTIN_FIELDS.length;
};
const inOrder = (changes: readonly Change[]): Change[] =>
  [...changes].sort((a, b) => rank(a.field) - rank(b.field) || ordinal(a.field, b.field));

/** [DROP-09] What a drop changed, e.g. "Do date → Sun 27 Sep · Deadline → Sun 4 Oct" (the toast and the drag callout). */
export function dropChangesText(changes: readonly Change[], words: ToastWords): string {
  return inOrder(changes)
    .map((c) => describeChange(c, words))
    .join(' · ');
}
