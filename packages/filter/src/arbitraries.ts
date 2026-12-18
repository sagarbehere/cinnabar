// fast-check generators of valid, normalized filter ASTs (test support; not exported from index.ts).
import fc from 'fast-check';
import {
  LIST_OPS,
  NAMED_REL_DATES,
  NAMED_REL_RANGES,
  LONG_UNITS,
  WEEKDAY_WHICH,
  normalize,
  type Condition,
  type Filter,
  type Literal,
  type Op,
} from './ast';
import {
  BUILTIN_FIELDS,
  isTextType,
  OPS_BY_TYPE,
  propertyField,
  fixedWords,
  type FieldInfo,
  type FilterProperty,
} from './fields';
import { addDays } from './dates';
import { PROPERTIES, TASK_TITLES } from './testing';

const date = fc
  .date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2030-12-31T00:00:00Z'), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));
const relDate = fc.oneof(
  fc.constantFrom(...NAMED_REL_DATES),
  fc.integer({ min: -400, max: 400 }).map((offsetDays) => ({ offsetDays })),
  fc.record({ offset: fc.integer({ min: -10, max: 10 }), unit: fc.constantFrom(...LONG_UNITS) }), // [FILT-26]
  fc.record({ weekday: fc.integer({ min: 1, max: 7 }), which: fc.constantFrom(...WEEKDAY_WHICH) }),
);
const relRange = fc.oneof(
  fc.constantFrom(...NAMED_REL_RANGES),
  fc.integer({ min: 0, max: 400 }).map((nextDays) => ({ nextDays })),
  fc.integer({ min: 0, max: 400 }).map((pastDays) => ({ pastDays })),
  fc.record({ next: fc.integer({ min: 0, max: 10 }), unit: fc.constantFrom(...LONG_UNITS) }), // [FILT-26]
  fc.record({ past: fc.integer({ min: 0, max: 10 }), unit: fc.constantFrom(...LONG_UNITS) }),
  fc.tuple(date, fc.integer({ min: 0, max: 60 })).map(([from, n]) => ({ from, to: addDays(from, n) })), // [FILT-26] A..B
  fc.record({ from: relDate, to: relDate }),
  fc.integer({ min: 1, max: 72 }).map((nextHours) => ({ nextHours })), // [FILT-22]
  fc.integer({ min: 1, max: 72 }).map((pastHours) => ({ pastHours })),
);
/** [FILT-22] `now`, and now moved by minutes or whole hours, as far as three days either way. */
const relNow = fc.oneof(
  fc.constant('now' as const),
  fc.integer({ min: -4320, max: 4320 }).map((nowMinutes) => ({ nowMinutes })),
  fc.integer({ min: -72, max: 72 }).map((h) => ({ nowMinutes: h * 60 || 0 })),
);
const NOW_OPS: readonly Op[] = ['eq', 'neq', 'lt', 'lte', 'gt', 'gte'];
// Any text, including quotes, backslashes, operators, keywords and non-ASCII.
const text = fc.oneof(
  fc.string({ maxLength: 12 }),
  fc.constantFrom('open', 'today', 'P2', '60m', 'a"b', 'c\\d', 'x & y', 'id:q', '2fa', '-', 'Straße', 'under:x'),
  fc.constantFrom('Today', 'NOW', 'Open', 'Tomorrow', 'Fri', '60M', 'Yes', 'In'), // [FILT-29] keywords in another case (review F4 of 35b6edb)
);
const tag = fc.oneof(fc.stringMatching(/^[a-z0-9_\-äö().:/]{1,8}$/), fc.constantFrom('deep work', 'a&b', 'x"y'));
const time = fc
  .tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }))
  .map(([h, m]) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
const number = fc.oneof(fc.integer({ min: -1000, max: 1000 }), fc.constantFrom(0.5, 2.25, 1000.125));

function element(field: FieldInfo): fc.Arbitrary<Literal> {
  switch (field.type) {
    case 'text':
    case 'long_text':
    case 'url':
      return text;
    case 'number':
      return number.filter((n) => !Object.is(n, -0));
    case 'duration':
      return fc.integer({ min: 0, max: 2000 });
    case 'date':
    case 'timestamp':
      return date;
    case 'time':
      return time;
    case 'boolean':
      return fc.boolean();
    case 'status':
    case 'kind':
      return fc.constantFrom(...(fixedWords(field.type) ?? []));
    case 'tags':
      return tag;
    case 'select':
    case 'multi_select':
      return fc.constantFrom(...(field.property?.options ?? []).map((o) => o.id));
    case 'parent':
      return fc.constant('');
  }
}

function condition(field: FieldInfo): fc.Arbitrary<Condition> {
  return fc.constantFrom(...OPS_BY_TYPE[field.type]).chain((op: Op): fc.Arbitrary<Condition> => {
    const base = { field: field.name, op };
    if (op === 'is_empty' || op === 'not_empty') return fc.constant(base);
    if (op === 'within') return relRange.map((rel) => ({ ...base, value: { rel } }));
    if (LIST_OPS.includes(op)) {
      return fc.array(element(field), { maxLength: 3 }).map((value) => ({ ...base, value }));
    }
    if ((field.type === 'date' || field.type === 'timestamp') && op !== 'contains') {
      const rel = NOW_OPS.includes(op) ? fc.oneof(relDate, relNow, relRange) : relDate; // [FILT-27] a span compared
      return fc
        .oneof(
          date,
          rel.map((r) => ({ rel: r })),
        )
        .map((value) => ({ ...base, value }));
    }
    if (op === 'contains' && isTextType(field.type)) {
      return text.map((value) => ({ ...base, value }));
    }
    return element(field).map((value) => ({ ...base, value }));
  });
}

/** Generator of valid, normalized filters over the given properties and task ids. */
export function makeFilterArb(
  properties: readonly FilterProperty[],
  taskIds: readonly string[],
  { sql = true } = {},
): fc.Arbitrary<Filter> {
  const fields: FieldInfo[] = [...BUILTIN_FIELDS, ...properties.map(propertyField)];
  const leaf: fc.Arbitrary<Filter> = fc.oneof(
    { weight: 8, arbitrary: fc.constantFrom(...fields).chain(condition) },
    {
      weight: 1,
      arbitrary: fc
        .record({ under: fc.constantFrom(...taskIds, 'missing-id'), includeSelf: fc.boolean() })
        .map(({ under, includeSelf }) => (includeSelf ? { under, includeSelf: true } : { under })),
    },
    ...(sql
      ? [
          {
            weight: 1,
            arbitrary: fc.constantFrom('estimate < 60', "title = 'a\"b'", 'depth > 1').map((s) => ({ sql: s })),
          },
        ]
      : []),
  );
  const tree = fc.letrec<{ node: Filter }>((tie) => ({
    node: fc.oneof(
      { depthSize: 'small', withCrossShrink: true },
      leaf,
      fc.array(tie('node'), { maxLength: 3 }).map((all) => ({ all })),
      fc.array(tie('node'), { minLength: 1, maxLength: 3 }).map((any) => ({ any })),
      tie('node').map((not) => ({ not })),
    ),
  })).node;
  return tree.map(normalize);
}

/** Valid, normalized filters over the test context. */
export const filterArb: fc.Arbitrary<Filter> = makeFilterArb(PROPERTIES, Object.keys(TASK_TITLES));

/** Filters without raw SQL (for the reference evaluator). */
export const evaluableFilterArb: fc.Arbitrary<Filter> = makeFilterArb(PROPERTIES, Object.keys(TASK_TITLES), {
  sql: false,
});
