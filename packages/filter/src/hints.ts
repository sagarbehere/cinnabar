// [FILT-30] What to write instead, when a filter that doesn't read uses another app's words (Todoist's `p1`, `no date`,
// `@home`, `overdue`; `and`, `or`, `not done`, a list in round brackets), or names a field nearly like one that exists
// ("Did you mean priority?"). The filter review of 2026-11-22, item 1y (e); D182.
import { BUILTIN_FIELDS, type SchemaContext } from './fields';

/** One of another app's forms, found in the text, and what to write in this language. */
interface Foreign {
  form: RegExp;
  hint: (m: RegExpMatchArray, ctx: SchemaContext) => string;
}

/** Todoist's priority: which property this account's `P` sets is core's (`propertyForP`), so the hint gives an example. */
const priorityHint = (n: string): string =>
  `p${n} is Todoist's: compare your priority property, such as priority = P${n}.`;

/** In the order they are looked for: the first found is the one said. */
const FOREIGN: readonly Foreign[] = [
  { form: /(?:^|[(!&|])\s*p([1-4])(?!\w)/, hint: (m) => priorityHint(m[1] ?? '1') }, // where a condition goes, not a value (P1)
  { form: /\bno\s+dates?\b/i, hint: () => 'For tasks with no date, write no do & no due & no deadline.' },
  { form: /(?:^|[\s(!&|])@([^\s()&|!#,[\]"]+)/, hint: (m) => `Tags are written with #: #${m[1] ?? ''}.` },
  { form: /\boverdue\b/i, hint: () => 'For overdue tasks, write open & (due < today | deadline < today).' },
  {
    form: /\bnot\s+(done|open)\b/i,
    hint: (m) => `Write !${(m[1] ?? 'done').toLowerCase()} for not ${m[1] ?? 'done'}.`,
  },
  { form: /\s(and|or)\s/i, hint: () => 'Write & for and, | for or.' },
  { form: /\b(?:not\s+)?in\s*\(/i, hint: () => 'A list goes in square brackets: priority in [P1, P2].' },
  {
    form: /(?:^|[\s(!&|])(today|tomorrow)\s*(?:$|[)&|])/i,
    hint: (m) =>
      `For ${(m[1] ?? 'today').toLowerCase()}'s tasks, write do <= ${(m[1] ?? 'today').toLowerCase()} (or due, deadline).`,
  },
];

/** [FILT-30] The hint for another app's form in `text`, or null when none is there. */
export function foreignHint(text: string, ctx: SchemaContext): string | null {
  for (const f of FOREIGN) {
    const m = text.match(f.form);
    if (m) return f.hint(m, ctx);
  }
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
