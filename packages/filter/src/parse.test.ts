import { describe, expect, it } from 'vitest';
import { NAMED_REL_DATES, NAMED_REL_RANGES } from './ast';
import { WEEKDAY_NAMES, weekdayNamed } from './dates';
import { asPropId, asPropKey, tasksViewColumns } from './fields';
import { formatBoxList, formatFilter } from './format';
import { parseFilter, readBoxItems, readBoxList } from './parse';
import { fixtureOptionId, schema } from './testing';
import { checkReadOnlySql, validateFilter } from './validate';

const parse = (text: string) => {
  const r = parseFilter(text, schema);
  if (!r.ok) throw new Error(`${text}: ${r.error.message}`);
  return r.filter;
};

describe('a task’s kind (ADR 260)', () => {
  it('[FILT-31] `kind = reminder`, `kind = task`, `!=`, `in`, in any case, written back as typed and lowercase', () => {
    expect(parse('kind = reminder')).toEqual({ field: 'kind', op: 'eq', value: 'reminder' });
    expect(parse('Kind = Reminder')).toEqual({ field: 'kind', op: 'eq', value: 'reminder' });
    for (const text of [
      'kind = reminder',
      'kind = task',
      'kind != reminder',
      'kind in [task, reminder]',
      'open & kind = reminder',
    ])
      expect(formatFilter(parse(text), schema), text).toBe(text);
  });

  it('[FILT-31] another value is refused naming the two; no bare word and no `kind:` form (ADR 260 decision 12)', () => {
    const r = parseFilter('kind = note', schema);
    expect(r.ok ? 'parsed' : r.error.message).toBe('kind needs task or reminder.');
    expect(parseFilter('reminder', schema).ok).toBe(false);
    expect(parseFilter('kind:reminder', schema).ok).toBe(false);
  });
});

describe('yes/no fields (ADR 071)', () => {
  it('[FILT-21] a yes/no reads like inbox: bare means yes, !field not yes; yes/no/true/false in any case', () => {
    expect(parse('billable')).toEqual({ field: 'billable', op: 'eq', value: true });
    expect(parse('!billable')).toEqual({ not: { field: 'billable', op: 'eq', value: true } });
    for (const [text, value] of [
      ['billable = yes', true],
      ['billable = YES', true],
      ['billable = no', false],
      ['billable = False', false],
      ['billable = true', true],
    ] as const) {
      expect(parse(text), text).toEqual({ field: 'billable', op: 'eq', value });
    }
    expect(formatFilter(parse('billable = true'), schema)).toBe('billable');
    expect(formatFilter(parse('billable = false'), schema)).toBe('billable = no');
    expect(formatFilter(parse('inbox = false'), schema)).toBe('inbox = no');
  });

  it("[FILT-17] [FILT-16] a yes/no is never empty, and a bare field that isn't yes/no needs a comparison", () => {
    const r = parseFilter('no billable', schema);
    expect(r.ok ? 'parsed' : r.error.message).toBe('A yes/no is never empty: use "!billable".');
    const e = parseFilter('estimate', schema);
    expect(e.ok ? 'parsed' : e.error.message).toMatch(/estimate needs a comparison/);
  });

  it("[PROP-21] yes and no are words for any field that isn't yes/no (a counterexample from the round-trip test)", () => {
    expect(parse('created_by not in [No]')).toEqual({ field: 'created_by', op: 'nin', value: ['No'] });
    expect(parse('created_by = Yes')).toEqual({ field: 'created_by', op: 'eq', value: 'Yes' });
    expect(parse('title contains no')).toEqual({ field: 'title', op: 'contains', value: 'no' }); // review F1: contains too
    expect(parse('waiting_on contains True')).toEqual({ field: 'waiting_on', op: 'contains', value: 'True' });
  });
});

describe('text syntax', () => {
  it('[FILT-04] parses every example in the spec', () => {
    expect(parse('do <= today & open')).toEqual({
      all: [
        { field: 'do_date', op: 'lte', value: { rel: 'today' } },
        { field: 'status', op: 'eq', value: 'open' },
      ],
    });
    expect(parse('do in this_week & open & (#work | #vps | priority >= P2)')).toEqual({
      all: [
        { field: 'do_date', op: 'within', value: { rel: 'this_week' } },
        { field: 'status', op: 'eq', value: 'open' },
        {
          any: [
            { field: 'tags', op: 'contains', value: 'work' },
            { field: 'tags', op: 'contains', value: 'vps' },
            { field: 'priority', op: 'gte', value: 'o-p2' },
          ],
        },
      ],
    });
    expect(parse('under:"Todo app" & !done')).toEqual({
      all: [{ under: 't1' }, { not: { field: 'status', op: 'eq', value: 'done' } }],
    });
    expect(parse('deadline within next 7d')).toEqual({
      field: 'deadline',
      op: 'within',
      value: { rel: { nextDays: 7 } },
    });
    expect(parse('estimate < 60m & energy = high')).toEqual({
      all: [
        { field: 'estimate', op: 'lt', value: 60 },
        { field: 'energy', op: 'eq', value: 'o-high' },
      ],
    });
    expect(parse('no do & no parent            # Inbox')).toEqual({
      all: [
        { field: 'do_date', op: 'is_empty' },
        { field: 'parent_id', op: 'is_empty' },
      ],
    });
  });

  it('[FILT-04] formats the examples canonically', () => {
    const canon = (t: string) => formatFilter(parse(t), schema);
    expect(canon('do in this_week & open & (#work | #vps | priority ≥ P2)')).toBe(
      'do in this week & open & (#work | #vps | priority >= P2)', // [FILT-26] written with spaces
    );
    expect(canon('no do & no parent            # Inbox')).toBe('no do & no parent');
    expect(canon('estimate < 60m & energy = high')).toBe('estimate < 1h & energy = high');
    expect(canon('')).toBe('');
  });

  it('[DATA-30] someday is a built-in boolean field; #someday stays an ordinary tag', () => {
    expect(parse('open & someday')).toEqual({
      all: [
        { field: 'status', op: 'eq', value: 'open' },
        { field: 'someday', op: 'eq', value: true },
      ],
    });
    expect(parse('#someday')).toEqual({ field: 'tags', op: 'contains', value: 'someday' });
    expect(formatFilter(parse('open & no do & !someday'), schema)).toBe('open & no do & !someday');
  });

  it('[DATA-28] inbox is a built-in boolean field: `inbox` and `!inbox`', () => {
    expect(parse('open & inbox')).toEqual({
      all: [
        { field: 'status', op: 'eq', value: 'open' },
        { field: 'inbox', op: 'eq', value: true },
      ],
    });
    expect(parse('!inbox')).toEqual({ not: { field: 'inbox', op: 'eq', value: true } });
    expect(parse('inbox = false')).toEqual({ field: 'inbox', op: 'eq', value: false });
    expect(formatFilter(parse('open & no do & !#someday & !inbox'), schema)).toBe('open & no do & !#someday & !inbox');
    expect(parseFilter('inboxes = 1', schema).ok).toBe(false); // a word boundary, not a prefix
  });

  it('[FILT-07] reports a position and message for syntax errors', () => {
    const r = parseFilter('do <= & open', schema);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatchObject({ offset: 6, line: 1, column: 7 });
    expect(r.error.message).toMatch(/but "&" found/);
  });

  it('[FILT-07] reports a position for resolution errors', () => {
    const r = parseFilter('open & energy = extreme', schema);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatchObject({ offset: 7, column: 8 });
    expect(r.error.message).toBe('"extreme" is not an option of energy (high, medium, low).');
  });

  it('[FILT-07] explains ambiguous or unknown task titles', () => {
    const dup = parseFilter('under:"Dup"', schema);
    expect(!dup.ok && dup.error.message).toMatch(/2 tasks are titled "Dup"/);
    const missing = parseFilter('under:"Nope"', schema);
    expect(!missing.ok && missing.error.message).toMatch(/No task is titled "Nope"/);
    expect(parse('under:id:"t3"')).toEqual({ under: 't3' });
  });
});

describe('validation', () => {
  it('[FILT-01] rejects unknown fields and accepts built-ins and property keys', () => {
    const r = parseFilter('mood = happy', schema);
    expect(!r.ok && r.error.message).toBe('Unknown field "mood".');
    expect(validateFilter({ field: 'mood', op: 'eq', value: 'x' }, schema)).toEqual([
      { message: 'Unknown field "mood".' },
    ]);
    expect(validateFilter({ field: 'do_date', op: 'is_empty' }, schema)).toEqual([]);
    expect(validateFilter({ field: 'estimate', op: 'lt', value: 30 }, schema)).toEqual([]);
  });

  it('[FILT-01] rejects properties that are not in the context (e.g. deleted)', () => {
    const noProps = { properties: [] };
    expect(validateFilter({ field: 'priority', op: 'eq', value: 'o-p1' }, noProps)).toEqual([
      { message: 'Unknown field "priority".' },
    ]);
  });

  it('[FILT-17] rejects operators that do not fit the field type', () => {
    expect(validateFilter({ field: 'do_date', op: 'has_any', value: ['x'] }, schema)[0]?.message).toMatch(
      /can't be used with do/,
    );
    expect(validateFilter({ field: 'tags', op: 'lt', value: 'x' }, schema)[0]?.message).toMatch(
      /can't be used with tags/,
    );
    expect(validateFilter({ field: 'parent_id', op: 'eq', value: 't1' }, schema)[0]?.message).toMatch(
      /can't be used with parent/,
    );
    expect(
      validateFilter({ field: 'estimate', op: 'within', value: { rel: 'this_week' } }, schema)[0]?.message,
    ).toMatch(/can't be used/);
    const r = parseFilter('title within this_week', schema);
    expect(r.ok).toBe(false);
  });

  it('[FILT-17] rejects values of the wrong shape', () => {
    expect(validateFilter({ field: 'do_date', op: 'eq', value: '2026-02-30' }, schema)[0]?.message).toMatch(
      /needs a date/,
    );
    expect(validateFilter({ field: 'estimate', op: 'eq', value: 1.5 }, schema)[0]?.message).toMatch(/duration/);
    expect(validateFilter({ field: 'status', op: 'eq', value: 'paused' }, schema)[0]?.message).toMatch(/open or done/);
    expect(validateFilter({ field: 'tags', op: 'contains', value: 'Work' }, schema)[0]?.message).toMatch(/lowercase/);
    expect(validateFilter({ field: 'tags', op: 'contains', value: 'deep work' }, schema)).toEqual([]);
    expect(validateFilter({ field: 'tags', op: 'contains', value: '#work' }, schema)[0]?.message).toMatch(/leading/);
    expect(validateFilter({ field: 'priority', op: 'eq', value: 'o-nope' }, schema)[0]?.message).toBe(
      'priority needs one of its options.',
    );
    expect(validateFilter({ any: [] }, schema)[0]?.message).toMatch(/at least one/);
  });
});

describe('raw SQL fragments', () => {
  it('[FILT-11] accepts single read-only expressions', () => {
    for (const ok of [
      'estimate < 60',
      "title LIKE '%;%'", // a semicolon inside a string literal is fine
      "replace(title, 'a', 'b') = 'x'",
      "EXISTS (SELECT 1 FROM json_each(tags) WHERE value = 'work')",
      '"updated_at" > created_at',
      "do_date <= date(:today, '+3 days')", // [FILT-19] a named relative date
      "title = ':not_a_date'", // inside quotes it's just text
    ]) {
      expect(checkReadOnlySql(ok, tasksViewColumns(schema)), ok).toBeNull();
    }
  });

  it('[FILT-11] rejects statements, DDL/DML, comments, parameters and unbalanced parentheses', () => {
    const cases: [string, RegExp][] = [
      ['1; DROP TABLE task', /single expression/],
      ['1 = 1 OR (DELETE FROM task)', /DELETE/],
      ["(SELECT 1) UNION SELECT load_extension('x')", /LOAD_EXTENSION/],
      ['1 -- comment', /Comments/],
      ['1 /* x */', /Comments/],
      ['estimate < ?', /Parameters/],
      ['estimate < :max', /Unknown date ":max". Fragments can use :today, :tomorrow/],
      ['estimate < @max', /Parameters/],
      ['1) OR (1', /Unbalanced/],
      ["title = 'open", /Unterminated/],
      ['PRAGMA writable_schema', /PRAGMA/],
      ['   ', /empty/],
    ];
    for (const [sql, message] of cases) expect(checkReadOnlySql(sql, tasksViewColumns(schema)), sql).toMatch(message);
    const r = parseFilter('sql:"1; DROP TABLE task"', schema);
    expect(!r.ok && r.error.message).toMatch(/single expression/);
  });
});

describe('readBoxList and formatBoxList', () => {
  it('[UI-20] [PROP-20] a list written as a box holds it reads back item for item, quoted where it must be', () => {
    const lists = [['a'], ['a', 'b c'], ['Low, really', 'x'], ['"q"', ' padded ', ''], ['back\\slash', 'say "hi"']];
    for (const items of lists) expect(readBoxList(formatBoxList(items)), formatBoxList(items)).toEqual(items);
    expect(formatBoxList(['High', 'Low, really'])).toBe('High, "Low, really"');
    expect(readBoxList(' a ,b ')).toEqual(['a', 'b']); // unquoted items trimmed
    expect(readBoxList('a, ')).toBeNull();
  });
});

describe('readBoxItems', () => {
  const places = (text: string) => readBoxItems(schema, 'tags', text)?.map((i) => [i.from, i.to, i.quoted]) ?? null;
  const values = (field: string, text: string) => readBoxItems(schema, field, text)?.map((i) => i.value) ?? null;

  it('[UI-97] each item of a list box, where it is, read with the box grammar; none in an unfinished list', () => {
    expect(places('ho')).toEqual([[0, 2, false]]);
    expect(places('work,  ho')).toEqual([
      [0, 4, false],
      [7, 9, false],
    ]);
    expect(places('work , ho')).toEqual([
      [0, 5, false],
      [7, 9, false],
    ]); // `to` past the spaces before the comma
    expect(places('"a, b", ho')).toEqual([
      [0, 6, true],
      [8, 10, false],
    ]); // a comma inside quotes separates nothing
    expect(places('work, "ho')).toEqual([
      [0, 4, false],
      [6, 9, false],
    ]); // an unfinished quote reads as a word that starts with one
    expect(places('work, ')).toBeNull(); // nothing after the comma
    expect(places('')).toEqual([]);
  });

  it("[UI-97] each item's value as the box reads it: a tag normalised, an option as its id, quoted or by id; undefined when it names none", () => {
    expect(values('tags', '#Home, work')).toEqual(['home', 'work']);
    expect(values('context', `"Laptop", id:"${fixtureOptionId('Phone')}", errand, Lap`)).toEqual([
      fixtureOptionId('Laptop'),
      fixtureOptionId('Phone'),
      fixtureOptionId('Errand'),
      undefined,
    ]);
    expect(values('nope', 'a')).toBeNull();
  });
});

describe('calendar words (ADR 221)', () => {
  const rel = (text: string) => (parse(`do = ${text}`) as { value: unknown }).value;
  const span = (text: string) => (parse(`do in ${text}`) as { value: unknown }).value;
  it('[FILT-05] a status is written as typed: status != done, status in [open, done] (the filter review’s item 1y (g))', () => {
    for (const text of ['status != done', 'status in [open, done]', 'status = open'])
      expect(formatFilter(parse(text), schema), text).toBe(text === 'status = open' ? 'open' : text);
  });

  it('[FILT-29] the language’s own words and field names read in any case, and are written back lowercase', () => {
    for (const [typed, lower] of [
      ['OPEN & Do <= TODAY', 'open & do <= today'],
      ['Has Due | No Parent', 'has due | no parent'],
      ['Priority >= P2 & Estimate < 60m', 'priority >= P2 & estimate < 60m'],
      ['do IN This Week | due WITHIN Next 3D', 'do in this week | due within next 3d'],
      [
        'due <= Start Of Month | do = Today+2W | do = FRI | do = Next Mon',
        'due <= start of month | do = today+2w | do = fri | do = next mon',
      ],
      ['due < NOW+3H | completed IN Last Year', 'due < now+3h | completed in last year'],
      [
        'title CONTAINS "x" & stage NOT IN [done] & tags HAS_ANY [work]',
        'title contains "x" & stage not in [done] & tags has_any [work]',
      ],
      ['Done | UNDER:"Todo app" | Urgent', 'done | under:"Todo app" | urgent'],
      ['estimate < 60M | estimate >= 1H30M', 'estimate < 60m | estimate >= 1h30m'],
      ['status = Open | status in [Open, DONE]', 'status = open | status in [open, done]'],
    ] as const) {
      expect(parse(typed), typed).toEqual(parse(lower));
      expect(formatFilter(parse(typed), schema), typed).toBe(formatFilter(parse(lower), schema));
    }
  });

  it('[FILT-29] a one-word relative date in any case is the word typed for an option, a tag or text (review F1 of 35b6edb)', () => {
    const when = {
      ...schema,
      properties: [
        ...schema.properties,
        {
          ...schema.properties[0]!,
          id: asPropId('p-when'),
          key: asPropKey('when'),
          type: 'select' as const,
          options: ['Now', 'Today', 'Tomorrow'].map((label) => ({ id: `o-w-${label}`, label })),
        },
      ],
    };
    const read = (text: string) => {
      const r = parseFilter(text, when);
      return r.ok ? r.filter : r.error.message;
    };
    expect(read('when = Today')).toEqual({ field: 'when', op: 'eq', value: 'o-w-Today' });
    expect(read('when in [Now, tomorrow]')).toEqual({ field: 'when', op: 'in', value: ['o-w-Now', 'o-w-Tomorrow'] });
    expect(read('estimate < now')).toMatch(/doesn't take relative dates/);
    expect(read('title contains 60M')).toEqual({ field: 'title', op: 'contains', value: '60M' }); // review F3 of 4b141ee
  });

  it('[FILT-26] periods, edges, day names and units read as their stored forms, and are written back with spaces', () => {
    expect([
      span('last week'),
      span('next month'),
      span('this year'),
      span('this_week'),
      span('next 2w'),
      span('past 1y'),
    ]).toEqual([
      { rel: 'last_week' },
      { rel: 'next_month' },
      { rel: 'this_year' },
      { rel: 'this_week' },
      { rel: { next: 2, unit: 'w' } },
      { rel: { past: 1, unit: 'y' } },
    ]);
    expect([
      rel('start of year'),
      rel('end_of_month'),
      rel('fri'),
      rel('Friday'),
      rel('next fri'),
      rel('last MON'),
    ]).toEqual([
      { rel: 'start_of_year' },
      { rel: 'end_of_month' },
      { rel: { weekday: 5, which: 'coming' } },
      { rel: { weekday: 5, which: 'coming' } },
      { rel: { weekday: 5, which: 'next_week' } },
      { rel: { weekday: 1, which: 'last' } },
    ]);
    expect([rel('today+2w'), rel('today-1m'), rel('today+3d')]).toEqual([
      { rel: { offset: 2, unit: 'w' } },
      { rel: { offset: -1, unit: 'm' } },
      { rel: { offsetDays: 3 } },
    ]);
    for (const [typed, written] of [
      ['do in this_week & due <= end_of_month', 'do in this week & due <= end of month'],
      ['due <= Friday & do >= last mon', 'due <= fri & do >= last mon'],
      ['completed within past 1m', 'completed within past 1m'],
      ['do = today+1y', 'do = today+1y'],
    ] as const)
      expect(formatFilter(parse(typed), schema), typed).toBe(written);
  });

  it('[FILT-26] a day’s name alone for a field that isn’t a date is the word typed; written back quoted', () => {
    expect(parse('stage = Mon')).toEqual({ field: 'stage', op: 'eq', value: 'o-s-mon' });
    expect(parse('stage in [mon, done]')).toEqual({ field: 'stage', op: 'in', value: ['o-s-mon', 'o-s-done'] });
    expect(formatFilter(parse('stage = Mon'), schema)).toBe('stage = "Mon"');
  });

  it('[FILT-26] R-523: an option named as a relative date, a span or a range between two is written quoted, and reads back as that option', () => {
    for (const label of [...NAMED_REL_DATES, ...NAMED_REL_RANGES, 'fri..mon']) {
      const f = parse(`stage = "${label}"`);
      expect(f, label).toEqual({ field: 'stage', op: 'eq', value: `o-s-${label}` });
      expect(parse(formatFilter(f, schema)), label).toEqual(f);
    }
  });

  it('[FILT-26] R-523: every day’s name, short or whole, in any case, is that day, as `weekdayNamed` reads it', () => {
    for (const name of WEEKDAY_NAMES)
      for (const typed of [
        name,
        name.toLowerCase(),
        name.toUpperCase(),
        name.slice(0, 3),
        name.slice(0, 3).toUpperCase(),
      ])
        expect(parse(`do = ${typed}`), typed).toEqual({
          field: 'do_date',
          op: 'eq',
          value: { rel: { weekday: weekdayNamed(name), which: 'coming' } },
        });
  });

  it('[FILT-26] a date or a span reaches at most ten years from today', () => {
    for (const text of [
      'do = today+11y',
      'do = today+121m',
      'do in next 523w',
      'do = today+3661d',
      'do in past 3661d',
    ]) {
      const r = parseFilter(text, schema);
      expect(r.ok ? null : r.error.message, text).toBe('A date can be moved by at most ten years.');
    }
    expect(parseFilter('do = today+10y', schema).ok).toBe(true);
  });
});

describe('spans compared, and ranges (ADR 221 decisions 5 and 6)', () => {
  it('[FILT-27] [FILT-26] a span after a comparison and a range A..B read as stored, and are written back as typed', () => {
    expect(parse('due <= this week')).toEqual({ field: 'due_date', op: 'lte', value: { rel: 'this_week' } });
    expect(parse('do in 2026-10-01..2026-10-31')).toEqual({
      field: 'do_date',
      op: 'within',
      value: { rel: { from: '2026-10-01', to: '2026-10-31' } },
    });
    expect(parse('due < start of month..today')).toEqual({
      field: 'due_date',
      op: 'lt',
      value: { rel: { from: 'start_of_month', to: 'today' } },
    });
    for (const [typed, written] of [
      ['due <= this_week', 'due <= this week'],
      ['do within today..fri', 'do in today..fri'],
      ['do = last mon..next fri', 'do = last mon..next fri'],
      ['completed >= 2026-01-01..today-3d', 'completed >= 2026-01-01..today-3d'],
      ['due > next 3h', 'due > next 3h'],
    ] as const)
      expect(formatFilter(parse(typed), schema), typed).toBe(written);
  });

  it('[FILT-26] a range written as two dates ends on or after it starts; its ends reach at most ten years', () => {
    const problem = (text: string) => {
      const r = parseFilter(text, schema);
      return r.ok ? null : r.error.message;
    };
    expect(problem('do in 2026-10-31..2026-10-01')).toBe('A range ends on or after it starts.');
    expect(problem('do in today..today+11y')).toBe('A date can be moved by at most ten years.');
    expect(problem('do in 2026-10-01..2026-10-01')).toBeNull();
    expect(problem('do in 2026-02-31..2026-03-02')).toBe('2026-02-31 is not a date.');
    expect(problem('estimate <= this week')).not.toBeNull(); // not a date
  });
});

describe('silent traps refused (the filter review, 2026-11-22)', () => {
  const problem = (text: string) => {
    const r = parseFilter(text, schema);
    return r.ok ? null : r.error;
  };
  it('[FILT-28] `#work*` is no wildcard: refused with both meanings; the tag itself written by its field', () => {
    expect(problem('#work*')?.message).toBe(
      '"*" isn\'t a wildcard in #work*: for tags that start with work, use sql: (Help → Filter syntax); for the tag “work*” itself, write tags contains "work*".',
    );
    expect(parse('tags contains "work*"')).toEqual({ field: 'tags', op: 'contains', value: 'work*' });
    // review F4 of 50b30a5: no advice about a stem that isn't one
    expect(problem('#work*x')?.message).toBe(
      '"*" isn\'t a wildcard in #work*x: for the tag “work*x” itself, write tags contains "work*x".',
    );
    expect(problem('#*')?.message).toBe(
      '"*" isn\'t a wildcard in #*: for the tag “*” itself, write tags contains "*".',
    );
    expect(formatFilter(parse('tags contains "work*"'), schema)).toBe('tags contains work*');
  });

  it("[FILT-28] text in single quotes is refused with its double-quoted form; a word beginning with ' is written quoted", () => {
    expect(problem("title = 'Call'")?.message).toBe('Text goes in double quotes: "Call".');
    expect(problem("title contains 'call mum'")?.message).toBe('Text goes in double quotes: "call mum".');
    expect(problem("stage in ['x, done]")?.message).toBe('Text goes in double quotes: "x".');
    expect(problem("under:'Home'")?.message).toBe('Text goes in double quotes: "Home".'); // review F8 of 50b30a5
    expect(formatFilter({ field: 'title', op: 'eq', value: "'x" }, schema)).toBe('title = "\'x"');
  });

  it('[FILT-28] a # and a space where a condition must follow is refused at its place; a comment elsewhere reads', () => {
    expect(problem('open & # calls')).toEqual({
      message: 'A tag is written without a space after #: #calls. A # and a space start a comment.',
      offset: 7,
      line: 1,
      column: 8,
    });
    expect(problem('# my week\nopen')).toBeNull(); // a first line's comment
    expect(problem('(open | !# x)')?.offset).toBe(9);
    expect(problem('title = "a & # b"')).toBeNull(); // inside quotes
    expect(problem('no do & no parent   # undated, top level')).toBeNull();
    expect(problem('open\n& #calls  # a comment\n& no do')).toBeNull();
    expect(problem('open & # work')?.message).toMatch(/: #work\./); // the word typed, review F1 of 50b30a5
    // review F2 of 50b30a5: a comment on a line of its own after an operator or a bracket still reads
    expect(problem('open &\n# work things\n#work')).toBeNull();
    expect(problem('(\n  # work\n  #work | #vps\n)')).toBeNull();
  });
});
