// [DATA-68] A name is one line: the rule, every writer of a name, and every reader of one stored otherwise.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { labelProblem, renameDevice } from './device';
import { updatedByText } from './updated-by';
import { readTaskAsRead } from './task-as-read';
import { taskFieldProblem } from './tasks';
import { flattenLines, oneLineName, storedName } from './one-line';
import { createProperty, updateProperty } from './operations/properties';
import { completeTasks, updateTasks } from './operations/tasks';
import {
  createSidebarGroup,
  createView,
  groupNameProblem,
  renameSidebarGroup,
  viewShapeProblem,
} from './operations/views';
import { findPropertyByKey } from './query';
import {
  createTestCore,
  readTask,
  repeatStored,
  runOp,
  storedRows,
  windowsLocalState,
  writtenElsewhere,
} from './testing';
import { inTx } from './tx';
import { getView, loadSidebarGroups } from './views';

const BROKEN = ' Trip \r\n\r\n to\tOslo\u2028now ';

describe('[DATA-68] the rule', () => {
  it('[DATA-68] a line break of any kind or a tab, with the white space around it, is one space; the ends trimmed', () => {
    expect(oneLineName(BROKEN)).toBe('Trip to Oslo now');
    expect(oneLineName('a\u0085b\u2029c\vd\fe\rf')).toBe('a b c d e f');
  });

  it('[DATA-68] nothing else changes: spaces typed in a row stay, as does every other character', () => {
    expect(oneLineName('Buy  milk  ·  eggs')).toBe('Buy  milk  ·  eggs');
    expect(oneLineName('\n\t')).toBe('');
  });

  it('[DATA-68] flattening keeps the ends, for a field the person is still typing in', () => {
    expect(flattenLines('Trip \nto ')).toBe('Trip to ');
  });

  it('[DATA-68] a stored name reads on one line; what isn’t text reads as none', () => {
    expect(storedName('a\nb')).toBe('a b');
    expect(storedName(42)).toBe('');
  });
});

describe('[DATA-68] every writer stores a name on one line', () => {
  it('[DATA-68] a task’s title, created and renamed', async () => {
    const t = createTestCore();
    const id = await t.task({ title: BROKEN });
    expect((await storedRows(t, 'task', { id }))[0]?.title).toBe('Trip to Oslo now');
    await runOp(t, updateTasks, { ids: [id], patch: { title: 'line one\nline two\tend' } });
    expect((await storedRows(t, 'task', { id }))[0]?.title).toBe('line one line two end');
  });

  it('[DATA-68] a view’s name and a sidebar group’s, created and renamed', async () => {
    const t = createTestCore();
    const view = await runOp(t, createView, { pinned: true, name: 'Trip\nto Oslo', filter: { all: [] } });
    expect((await storedRows(t, 'view', { id: view }))[0]?.name).toBe('Trip to Oslo');
    let group = '';
    await inTx(t.ctx, async (tx) => void (group = await createSidebarGroup(tx, t.ctx, { name: 'Work\n\nstuff' })));
    expect((await storedRows(t, 'sidebar_group', { id: group }))[0]?.name).toBe('Work stuff');
    await inTx(t.ctx, (tx) => renameSidebarGroup(tx, t.ctx, { id: group, name: 'Home\tlife' }));
    expect((await storedRows(t, 'sidebar_group', { id: group }))[0]?.name).toBe('Home life');
  });

  it('[DATA-68] a property’s name and its options’ labels, created and changed', async () => {
    const t = createTestCore();
    const id = await runOp(t, createProperty, {
      key: 'stage',
      name: 'Stage\nof work',
      type: 'select',
      options: [{ label: 'To\ndo' }],
    });
    let p = findPropertyByKey(await t.schema(), 'stage', { flagged: false });
    expect([p?.name, p?.options.map((o) => o.label)]).toEqual(['Stage of work', ['To do']]);
    await runOp(t, updateProperty, { id, edit: { name: 'Phase\t1', options: [{ label: 'Doing\r\nnow' }] } });
    p = findPropertyByKey(await t.schema(), 'stage', { flagged: false });
    expect([p?.name, p?.options.map((o) => o.label)]).toEqual(['Phase 1', ['Doing now']]);
  });

  it('[DATA-68] a device’s label: kept on one line, and judged as it will be kept', async () => {
    const t = createTestCore();
    expect(await renameDevice(windowsLocalState(), t.ctx, 'Studio\nMac')).toBe('Studio Mac');
    expect(labelProblem('\n\t')).toBe('This device needs a name.');
  });
});

describe('[DATA-68] a name stored otherwise reads on one line', () => {
  it('[DATA-68] a title, a view’s, a group’s and a property’s name, an option’s label, as an older version stored them', async () => {
    const t = createTestCore();
    const task = await t.task({ title: 'x' });
    const view = await runOp(t, createView, { pinned: true, name: 'v', filter: { all: [] } });
    let group = '';
    await inTx(t.ctx, async (tx) => void (group = await createSidebarGroup(tx, t.ctx, { name: 'g' })));
    const prop = await runOp(t, createProperty, { key: 'stage', name: 's', type: 'select', options: [{ label: 'o' }] });
    const option = findPropertyByKey(await t.schema(), 'stage', { flagged: false })?.options[0]?.id;
    await writtenElsewhere(t, [
      { table: 'task', id: task, values: { title: 'line one\nline two' } },
      { table: 'view', id: view, values: { name: 'Trip\nto Oslo' } },
      { table: 'sidebar_group', id: group, values: { name: 'Work\tstuff' } },
      {
        table: 'property_def',
        id: prop,
        values: { name: 'Stage\nof work', options: JSON.stringify([{ id: option, label: 'To\ndo' }]) },
      },
    ]);
    expect((await readTask(t, task)).title).toBe('line one line two');
    expect((await getView(t.ctx, view)).name).toBe('Trip to Oslo');
    expect((await loadSidebarGroups(t.ctx)).find((g) => g.id === group)?.name).toBe('Work stuff');
    const p = findPropertyByKey(await t.schema(), 'stage', { flagged: false });
    expect([p?.name, p?.options.map((o) => o.label)]).toEqual(['Stage of work', ['To do']]);
  });
});

describe('[DATA-68] a name judged as it will be stored', () => {
  it('[DATA-68] [DATA-05] a name of line breaks alone, of any kind, is empty: refused as a blank one is', () => {
    for (const blank of ['\u0085', '\u2028\t', ' \r\n '])
      expect([taskFieldProblem('title', blank), viewShapeProblem({ name: blank }), groupNameProblem(blank)]).toEqual([
        'A task needs a title.',
        'A view needs a name.',
        'A group needs a name.',
      ]);
  });

  it('[DATA-68] get_task reads a signer’s label an older version stored on two lines on one', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'x' });
    await writtenElsewhere(t, 'task', id, { created_by: 'Studio\nMac', updated_by: 'Old\tiPad' });
    const read = await readTaskAsRead(t.ctx, await t.schema(), id);
    if (read.kind !== 'task') throw new Error(read.kind);
    expect([read.task.created.by, read.task.updated.by]).toEqual(['Studio Mac', 'Old iPad']);
  });

  it('[DATA-68] a signer’s label an older version stored on two lines reads on one', () => {
    expect([updatedByText('Studio\nMac'), updatedByText('agent:Her\nmes')]).toEqual([
      'updated by Studio Mac',
      'updated by agent Her mes',
    ]);
  });

  it('[DATA-68] a done copy of a series whose stored title holds a line break is written on one line', async () => {
    const t = createTestCore();
    const series = await t.task({ title: 'x' });
    await writtenElsewhere(t, 'task', series, { title: 'Water\nthe plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, series, 'FREQ=DAILY');
    await runOp(t, completeTasks, { ids: [series] });
    const copies = (await storedRows(t, 'task')).filter((r) => r.id !== series);
    expect(copies.map((r) => r.title)).toEqual(['Water the plants']);
  });
});
