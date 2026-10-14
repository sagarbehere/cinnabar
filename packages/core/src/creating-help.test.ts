import { describe, expect, it } from 'vitest';
import {
  CREATING_HELP_EDITING, CREATING_HELP_ENTRY, CREATING_HELP_VIEW, CREATING_HELP_EXAMPLE, CREATING_HELP_INTRO, CREATING_HELP_VALUES, helpCodes, type ValueKind,
} from './creating-help';
import { FILTER_HELP, FILTER_HELP_NOTES } from './filter-help';
import { parseDuration } from '@cinnabar/filter';
import { parseDatePhrase } from './dates';
import { parseQuickEntry } from './quick-entry';
import { tagProblem } from '@cinnabar/filter';
import { parseFilter } from '@cinnabar/filter';
import { createDefaultRegistry } from './commands/defaults';
import { UndoStack } from './commands/undo';
import { loadSchema } from './query';
import { inTx } from './tasks';
import { addMockProperties, createTestCore, fixtureDefs, optionId, propertyDef, taskByTitle } from './testing';
import { getView } from './views';
import { createView } from './operations/views';
import { NOTHING_LOADED } from './property-for-p';

// The fixture's properties, as the page's examples assume them, plus a yes/no and a number field.
const properties = fixtureDefs(propertyDef('urgent', 'Urgent', 'boolean', [], 'b1'), propertyDef('points', 'Points', 'number', [], 'b2'));
const today = '2026-10-01';
const read = (text: string) => parseQuickEntry(text, { properties, today, weekStart: 1 });

/** Whether one example of a kind of value is accepted, through the reader the app uses for it. */
const accepts: Record<ValueKind, (code: string) => boolean> = {
  date: (c) => parseDatePhrase(c, today, 1) !== undefined,
  duration: (c) => parseDuration(c) !== undefined,
  number: (c) => read(`Task /points ${c}`).values.props.points !== undefined,
  select: (c) => read(`Task /priority ${c}`).values.props.priority !== undefined,
  text: (c) => read(`Task /waiting on ${c}`).title === 'Task',
  boolean: (c) => (c.startsWith('/') ? read(`Task ${c}`).values.props.urgent === true : read(`Task /urgent ${c}`).title === 'Task'),
  tag: (c) => tagProblem(c) === null,
};

describe('Help → Creating tasks', () => {
  it('[UI-71] every quick entry example is read in full, as the page says', () => {
    for (const row of CREATING_HELP_ENTRY.rows) {
      for (const code of row.codes) {
        const q = read(row.check === 'time' ? code : `Task ${code}`); // a time example is a whole entry
        if (row.check === 'time') {
          expect(q.title, code).toBe('Call mum 5pm'); // the time stays in the title
          expect(q.values.do_date, code).toBe('2026-10-02'); // the date still counts
        } else {
          expect(q.title, code).toBe('Task');
          expect(q.spans.every((s) => s.counts), code).toBe(true);
        }
      }
    }
  });

  it('[UI-71] every value that "works" is accepted, and every one that "doesn’t" is rejected', () => {
    for (const row of CREATING_HELP_VALUES) {
      const works = helpCodes(row.works);
      expect(works.length, row.label).toBeGreaterThan(0);
      for (const code of works) expect(accepts[row.kind](code), `${row.label}: ${code}`).toBe(true);
      for (const code of helpCodes(row.doesnt)) expect(accepts[row.kind](code), `${row.label}, doesn’t: ${code}`).toBe(false);
    }
  });

  it('[UI-71] the example at the top sets what it shows', () => {
    expect(read(CREATING_HELP_EXAMPLE)).toMatchObject({ title: 'Call mum about the insurance', values: { tags: ['calls'], do_date: '2026-10-02', due_date: '2026-10-09' } });
  });

  it('[UI-71] [CMD-07] every key in Help’s text is in braces in the registry’s notation, which the page shows per platform (ADR 102 decision 5)', () => {
    const sections = [CREATING_HELP_ENTRY, CREATING_HELP_VIEW, CREATING_HELP_EDITING, ...FILTER_HELP];
    const texts = [
      CREATING_HELP_INTRO, ...FILTER_HELP_NOTES, ...CREATING_HELP_VALUES.flatMap((v) => [v.works, v.doesnt]),
      ...sections.flatMap((s) => [s.intro ?? '', ...s.rows.map((r) => r.meaning)]),
    ];
    const outsideCode = (t: string) => t.split('`').filter((_, i) => i % 2 === 0).join(' ');
    const braces = texts.flatMap((t) => outsideCode(t).match(/\{[^}]*\}?/g) ?? []);
    expect(braces.length).toBeGreaterThan(0);
    for (const b of braces) {
      const keys = /^\{keys:([^}]+)\}$/.exec(b)?.[1];
      expect(keys, b).toBeDefined();
      for (const part of keys!.split(/\+(?!$)/)) expect(part, b).toMatch(/^(?:[A-Z][a-z]+)+$|^[A-Z0-9.,/#?]$/);
    }
  });

  it('[UI-71] "In a view": a task created in the example view gets the tag and the priority, as the page says', async () => {
    const [filterText] = CREATING_HELP_VIEW.rows.flatMap((r) => helpCodes(r.meaning));
    expect(filterText).toBe('#work & priority = P1');
    const t = createTestCore();
    await addMockProperties(t);
    const schema = await t.schema();
    const parsed = parseFilter(filterText as string, schema.filter);
    if (!parsed.ok) throw new Error(parsed.error.message);
    let viewId = '';
    await inTx(t.ctx, async (tx) => {
      viewId = await createView(tx, t.ctx, schema, { pinned: true, name: 'Work P1', filter: parsed.filter });
    });
    const ctx = { core: t.ctx, undo: new UndoStack(), selection: [], editing: false, view: await getView(t.ctx, viewId), loaded: NOTHING_LOADED, schema: () => loadSchema(t.ctx) };
    await createDefaultRegistry().run('task.new', ctx, { title: 'Draft the plan' });
    expect(await taskByTitle(t, 'Draft the plan')).toMatchObject({ tags: ['work'], priority: optionId(schema, 'priority', 'P1') });
  });
});
