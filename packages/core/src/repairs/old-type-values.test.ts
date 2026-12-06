import { describe, expect, it } from 'vitest';
import { maintenance } from '../maintenance';
import { changePropertyType, createProperty } from '../operations/properties';
import type { PropertyDef } from '../query';
import { inTx } from '../tx';
import { setPropertyTx } from '../tasks';
import { readTask, storedRows, testCore, type TestCore, runOp, writtenElsewhere } from '../testing';
import { taskPropId } from '../ids';

// [DATA-41] A value of a property's old type, written by a device that hadn't yet seen the type change
// (ADR 088 decision 1, R-51). Each case is the race as it happens: the type changes here, then a write
// made with the old schema arrives.

type Type = PropertyDef['type'];

/** A property `f` of type `from` with options A and B (or `labels`), a task, the type changed to `to`, then `late` written with the old schema (none: the type change alone). */
async function race(
  from: Type,
  to: Type,
  late: ((opt: (label: string) => string) => unknown) | null,
  before?: (opt: (label: string) => string) => unknown,
  labels = ['A', 'B'],
) {
  const t = await testCore();
  await runOp(t, createProperty, { key: 'f', name: 'F', type: from, options: labels.map((label) => ({ label })) });
  const old = await t.schema();
  const p = old.properties[0]!;
  const opt = (label: string) => p.options.find((o) => o.label === label)!.id;
  const task = await t.task({ title: 'Plan trip', ...(before ? { props: { f: before(opt) } } : {}) });
  await inTx(
    t.ctx,
    async (tx) => void (await changePropertyType(tx, t.ctx, old, { id: p.id, type: to, convert: true })),
  );
  if (late) await inTx(t.ctx, (tx) => setPropertyTx(tx, t.ctx, old, task, 'f', late(opt)));
  return { t, task, p, opt };
}

const shown = async (t: TestCore, task: string) => (await readTask(t, task)).f;
const aside = async (t: TestCore, task: string, property: string) => {
  const [row] = await storedRows(t, 'task_prop', { task_id: task, property_id: property });
  return row?.orphaned == null ? null : (JSON.parse(String(row.orphaned)) as unknown);
};
const liveRows = async (t: TestCore, task: string) =>
  (await storedRows(t, 'task_option', { task_id: task })).filter((r) => r.isDeleted !== 1).map((r) => r.option_id);

describe('a value of an old type is finished as the type change would have finished it ([DATA-41])', () => {
  it('[DATA-41] select → multi-select: a late option becomes a list of one, in rows', async () => {
    const { t, task, opt } = await race('select', 'multi_select', (o) => o('A'));
    const report = await maintenance(t.ctx);
    expect(report.oldTypeValues).toEqual([{ task, property: 'f', outcome: 'converted' }]);
    expect(await shown(t, task)).toEqual([opt('A')]);
    expect(await liveRows(t, task)).toEqual([opt('A')]);
  });

  it('[DATA-41] select → multi-select: a late option replaces the rows the type change made from the earlier one', async () => {
    const { t, task, opt } = await race(
      'select',
      'multi_select',
      (o) => o('A'),
      (o) => o('B'),
    );
    expect(await shown(t, task)).toEqual([opt('B')]); // the rows hide the late value until the repair
    await maintenance(t.ctx);
    expect(await shown(t, task)).toEqual([opt('A')]);
  });

  it('[DATA-41] [PROP-10] a late value set aside replaces what the type change set aside: it had replaced that value too', async () => {
    const { t, task, p } = await race(
      'text',
      'number',
      () => 'abc',
      () => 'twelve',
    );
    expect(await aside(t, task, p.id)).toBe('twelve'); // the type change's
    await maintenance(t.ctx);
    expect(await aside(t, task, p.id)).toBe('abc');
  });

  it('[DATA-41] multi-select → select: late rows with one option become it; with two they are set aside; the rows go', async () => {
    const one = await race('multi_select', 'select', (o) => [o('B')]);
    await maintenance(one.t.ctx);
    expect(await shown(one.t, one.task)).toBe(one.opt('B'));
    expect(await liveRows(one.t, one.task)).toEqual([]);
    const two = await race('multi_select', 'select', (o) => [o('A'), o('B')]);
    await maintenance(two.t.ctx);
    expect(await shown(two.t, two.task)).toBeNull();
    expect(await aside(two.t, two.task, two.p.id)).toEqual([two.opt('A'), two.opt('B')]);
    expect(await liveRows(two.t, two.task)).toEqual([]);
  });

  it('[DATA-41] [PROP-15] to text: options by their labels, a number as written, a yes/no as words', async () => {
    const rows = await race('multi_select', 'text', (o) => [o('A'), o('B')]);
    const option = await race('select', 'text', (o) => o('B'));
    const number = await race('number', 'text', () => 5);
    const tiny = await race('number', 'text', () => 1e-7); // written out, as a type change writes it (R-130)
    const flag = await race('boolean', 'text', () => true);
    for (const r of [rows, option, number, tiny, flag]) await maintenance(r.t.ctx);
    expect([
      await shown(rows.t, rows.task),
      await shown(option.t, option.task),
      await shown(number.t, number.task),
      await shown(tiny.t, tiny.task),
      await shown(flag.t, flag.task),
    ]).toEqual(['A, B', 'B', '5', '0.0000001', 'yes']);
    expect(await liveRows(rows.t, rows.task)).toEqual([]);
  });

  it('[DATA-41] [PROP-15] B-121, review F2 of cfd06fb: to text, a label with a comma is quoted, as the type change itself writes it', async () => {
    const labels = ['A', 'Low, really'];
    const late = await race('multi_select', 'text', (o) => [o('A'), o('Low, really')], undefined, labels);
    await maintenance(late.t.ctx);
    const changed = await race('multi_select', 'text', null, (o) => [o('A'), o('Low, really')], labels); // the type change converts it
    expect(await shown(late.t, late.task)).toBe('A, "Low, really"');
    expect(await shown(changed.t, changed.task)).toBe('A, "Low, really"');
  });

  it('[DATA-41] [PROP-10] text that doesn’t read as the new type is set aside, never shown as it', async () => {
    for (const [to, late] of [
      ['number', 'abc'],
      ['date', 'next spring'],
      ['boolean', 'hello'],
    ] as const) {
      const r = await race('text', to, () => late);
      await maintenance(r.t.ctx);
      expect(await aside(r.t, r.task, r.p.id)).toBe(late);
      expect(await shown(r.t, r.task)).toBe(to === 'boolean' ? false : null); // a yes/no is never empty ([DATA-31])
    }
  });

  it('[DATA-41] text that reads as the new type is converted: a number, a yes/no, an option’s label', async () => {
    const number = await race('text', 'number', () => '12');
    const flag = await race('text', 'boolean', () => 'yes');
    const label = await race('text', 'select', () => 'B');
    for (const r of [number, flag, label]) await maintenance(r.t.ctx);
    expect([
      await shown(number.t, number.task),
      await shown(flag.t, flag.task),
      await shown(label.t, label.task),
    ]).toEqual([12, true, label.opt('B')]);
  });

  it('[DATA-41] [DATA-12] a select value naming no option stays as it is (ADR 087 decision 5); so does a value that fits', async () => {
    const unknown = await race('text', 'select', () => 'free words');
    expect((await maintenance(unknown.t.ctx)).oldTypeValues).toEqual([]);
    expect(await shown(unknown.t, unknown.task)).toBe('free words');
    const fitting = await race('number', 'duration', () => 30);
    expect((await maintenance(fitting.t.ctx)).oldTypeValues).toEqual([]);
  });

  it('[DATA-41] a number that isn’t whole minutes is set aside as a duration, and the next pass finds nothing', async () => {
    const r = await race('number', 'duration', () => 1.5);
    expect((await maintenance(r.t.ctx)).oldTypeValues).toEqual([{ task: r.task, property: 'f', outcome: 'set aside' }]);
    expect(await aside(r.t, r.task, r.p.id)).toBe(1.5);
    expect((await maintenance(r.t.ctx)).oldTypeValues).toEqual([]);
  });
});

describe('a value of a shape no reader here takes (ADR 251)', () => {
  it('[DATA-41] [PROP-10] is left as stored on every type, never converted or set aside, and shows as no value (a date property’s, its date)', async () => {
    for (const type of ['text', 'number', 'select', 'boolean', 'date', 'multi_select'] as const) {
      const t = await testCore();
      const p = await runOp(t, createProperty, { key: 'f', name: 'F', type, options: [{ label: 'A' }] });
      for (const shape of [{ rich: 'A' }, [1, 2], { date: '2026-12-07', time: '09:00' }, null]) {
        const task = await t.task({ title: 'Plan trip' });
        const value = JSON.stringify(shape); // a newer version's form, or damage
        await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, task, p), {
          task_id: task,
          property_id: p,
          value,
          isDeleted: 0,
        });
        expect((await maintenance(t.ctx)).oldTypeValues, `${type} ${value}`).toEqual([]);
        expect((await storedRows(t, 'task_prop', { task_id: task }))[0]).toMatchObject({ value, orphaned: null });
        const dated = type === 'date' && shape !== null && 'date' in shape; // [PROP-27] a date property's value reads as its date
        expect((await shown(t, task)) ?? null).toBe(type === 'boolean' ? false : dated ? '2026-12-07' : null);
      }
    }
  });

  it('[DATA-41] [PROP-10] a type change leaves a date property’s value of an unknown shape as stored, neither converted nor set aside', async () => {
    const t = await testCore();
    const p = await runOp(t, createProperty, { key: 'f', name: 'F', type: 'date' });
    const task = await t.task({ title: 'Plan trip' });
    const value = '{"rich":1}';
    await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, task, p), {
      task_id: task,
      property_id: p,
      value,
      isDeleted: 0,
    });
    await inTx(
      t.ctx,
      async (tx) =>
        void (await changePropertyType(tx, t.ctx, await t.schema(), { id: p, type: 'text', convert: true })),
    );
    expect((await storedRows(t, 'task_prop', { task_id: task }))[0]).toMatchObject({ value, orphaned: null });
  });
});
