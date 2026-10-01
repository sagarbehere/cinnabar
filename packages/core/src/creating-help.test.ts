import { describe, expect, it } from 'vitest';
import {
  CREATING_HELP_EDITING, CREATING_HELP_ENTRY, CREATING_HELP_VIEW, CREATING_HELP_EXAMPLE, CREATING_HELP_VALUES, helpCodes, type ValueKind,
} from './creating-help';
import { parseDatePhrase, parseDuration } from './dates';
import type { PropertyDef } from './query';
import { parseQuickEntry } from './quick-entry';
import { tagProblem } from './tasks';
import { parseFilter } from '@cinnabar/filter';
import { createDefaultRegistry } from './commands/defaults';
import { UndoStack } from './commands/undo';
import { getTask, loadSchema } from './query';
import { inTx } from './tasks';
import { addMockProperties, createTestCore, optionId } from './testing';
import { createViewTx, getView } from './views';

const prop = (key: string, name: string, type: PropertyDef['type'], options: string[] = [], order = key): PropertyDef => ({
  id: `p-${key}`, key, name, type, options: options.map((label) => ({ id: `o-${key}-${label}`, label })),
  default_value: null, show_as_chip: false, inherited: false, order_key: order,
});
// The fixture's properties, as the page's examples assume them.
const properties = [
  prop('priority', 'Priority', 'select', ['P1', 'P2', 'P3', 'P4'], 'a'),
  prop('estimate', 'Estimate', 'duration', [], 'b'),
  prop('waiting_on', 'Waiting on', 'text', [], 'c'),
  prop('urgent', 'Urgent', 'boolean', [], 'd'),
  prop('points', 'Points', 'number', [], 'e'),
];
const today = '2026-10-01';
const read = (text: string) => parseQuickEntry(text, { properties, today });

/** Whether one example of a kind of value is accepted, through the reader the app uses for it. */
const accepts: Record<ValueKind, (code: string) => boolean> = {
  date: (c) => parseDatePhrase(c, today) !== undefined,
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

  it('[UI-71] the example at the top sets what it shows; the editing section names real keys', () => {
    expect(read(CREATING_HELP_EXAMPLE)).toMatchObject({ title: 'Call mum about the insurance', values: { tags: ['calls'], do_date: '2026-10-02', due_date: '2026-10-09' } });
    for (const row of CREATING_HELP_EDITING.rows) for (const k of row.meaning.match(/\{([^}]+)\}/g) ?? []) expect(['{Enter}', '{Esc}', '{→}', '{⌫}']).toContain(k);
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
      viewId = await createViewTx(tx, t.ctx, schema, { name: 'Work P1', filter: parsed.filter });
    });
    const ctx = { core: t.ctx, undo: new UndoStack(), selection: [], editing: false, view: await getView(t.ctx, viewId), schema: () => loadSchema(t.ctx) };
    await createDefaultRegistry().run('task.new', ctx, { title: 'Draft the plan' });
    const [row] = await t.storage.query<{ id: string }>({ sql: "SELECT id FROM task WHERE title = 'Draft the plan'", params: [] });
    expect(await getTask(t.ctx, schema, row!.id)).toMatchObject({ tags: ['work'], priority: optionId(schema, 'priority', 'P1') });
  });
});
