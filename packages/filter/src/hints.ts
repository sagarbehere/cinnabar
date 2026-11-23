// [FILT-30] What to write instead, where a filter stops reading because of another app's words (Todoist's `p1`,
// `no date`, `@home`, `overdue`; `and`, `or`, `not done`, a list in round brackets), or names a field nearly like one
// that exists ("Did you mean priority?"). Each hint is tied to where the error is (review F1 of 4b141ee): the name the
// language doesn't know, or the text at the parser's error. The filter review of 2026-11-22, item 1y (e); D182.
import { BUILTIN_FIELDS, type SchemaContext } from './fields';

/** Todoist's priority: which property this account's `P` sets is core's (`propertyForP`), so the hint gives an example. */
const priorityHint = (n: string): string =>
  `p${n} is Todoist's: compare your priority property, such as priority = P${n}.`;

/** [FILT-30] Another app's word, written where a field goes (`afterNo`: after `no`), and what to write instead; null for any other name. */
export function unknownNameHint(name: string, afterNo: boolean): string | null {
  const p = /^p([1-4])$/.exec(name);
  if (p) return priorityHint(p[1] ?? '1');
  if (afterNo && (name === 'date' || name === 'dates'))
    return 'For tasks with no date, write no do & no due & no deadline.';
  if (name === 'overdue') return 'For overdue tasks, write open & (due < today | deadline < today).';
  if (name === 'today' || name === 'tomorrow') return `For ${name}'s tasks, write do <= ${name} (or due, deadline).`;
  return null;
}

/** [FILT-30] Another app's form at the parser's error (`offset` in `text`), and what to write instead; null when none is. */
export function syntaxHint(text: string, offset: number): string | null {
  const before = text.slice(0, offset);
  const at = text.slice(offset);
  const tag = /^@([^\s()&|!#,[\]"]+)/.exec(at);
  if (tag) return `Tags are written with #: #${tag[1] ?? ''}.`;
  if (/^(and|or)(?![\w])/i.test(at)) return 'Write & for and, | for or.';
  if (/^\(/.test(at) && /\bin\s*$/i.test(before)) return 'A list goes in square brackets: priority in [P1, P2].';
  const not = /^(done|open)(?![\w])/i.exec(at);
  if (not && /\bnot\s+$/i.test(before))
    return `Write !${(not[1] ?? 'done').toLowerCase()} for not ${not[1] ?? 'done'}.`;
  return null;
}

/** How many single-letter edits (insert, delete, change, swap two neighbours) turn `a` into `b`. */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) (d[0] as number[])[j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const row = d[i] as number[];
      const up = d[i - 1] as number[];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min((up[j] as number) + 1, (row[j - 1] as number) + 1, (up[j - 1] as number) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j] as number, ((d[i - 2] as number[])[j - 2] as number) + 1);
    }
  return (d[a.length] as number[])[b.length] as number;
}

/** [FILT-30] The one field name nearest to `name`, at most two edits away (`priorty` → `priority`), or null. */
export function nearestField(name: string, ctx: SchemaContext): string | null {
  const names = [...new Set([...BUILTIN_FIELDS.map((f) => f.alias), ...ctx.properties.map((p) => p.key)])];
  const near = names.map((n) => ({ n, d: editDistance(name, n) })).filter((x) => x.d <= 2);
  const best = Math.min(...near.map((x) => x.d));
  const at = near.filter((x) => x.d === best);
  return at.length === 1 ? (at[0]?.n ?? null) : null;
}
