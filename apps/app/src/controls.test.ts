import { describe, expect, it } from 'vitest';
import { controlRunner } from './controls';

function setup() {
  const ran: string[] = [];
  let shifted = false;
  let trashOpen = false;
  const asked: [string, number, number | undefined][] = [];
  const runner = controlRunner<string>({
    run: async (command, ...[args, target]) =>
      void ran.push(`${command} ${JSON.stringify(args)}${target ? ` on ${target}` : ''}`),
    inTrash: () => trashOpen,
    list: { select: (row) => ran.push(`select ${row}`), target: (keys) => `row ${keys.join(',')}` },
    trash: { select: (row) => ran.push(`select trash ${row}`), target: (row) => `trash row ${row}` },
    view: (id) => (id === 'gone' ? undefined : `view ${id}`),
    group: (id) => (id === 'gone' ? undefined : `group ${id}`),
    ignored: (input, at, pickedAt) => (asked.push([input, at, pickedAt]), shifted),
  });
  return { ran, asked, runner, shift: (on: boolean) => (shifted = on), openTrash: () => (trashOpen = true) };
}

describe('a control runs its command (ADR 101)', () => {
  it('[UI-61] runs the command it names, with its arguments; with a row, selects that row first and runs on it', async () => {
    const { ran, runner, openTrash } = setup();
    await runner('view.edit', {});
    await runner('edit.undo', { args: { version: 3 } });
    await runner('tree.expand', { row: 'a' });
    openTrash();
    await runner('trash.restore', { row: 'x' });
    expect(ran).toEqual([
      'view.edit undefined',
      'edit.undo {"version":3}',
      'select a',
      'tree.expand undefined on row a',
      'select trash x',
      'trash.restore undefined on trash row x',
    ]);
  });

  it('[UI-58] with a view, runs on that view as if it were open, selecting nothing; a view gone runs nothing (ADR 104)', async () => {
    const { ran, runner } = setup();
    await runner('view.delete', { view: 'v1' });
    await runner('view.reset', { view: 'gone' });
    expect(ran).toEqual(['view.delete undefined on view v1']);
  });

  it('[CMD-62] with a sidebar group, runs on that group, selecting nothing; a group gone runs nothing', async () => {
    const { ran, runner } = setup();
    await runner('group.delete', { group: 'g1' });
    await runner('group.moveUp', { group: 'gone' });
    expect(ran).toEqual(['group.delete undefined on group g1']);
  });

  it('[UI-53] with tasks, runs on those tasks, selecting nothing: a pane’s field saves to the tasks it was typed for (ADR 164, ADR 055)', async () => {
    const { ran, runner } = setup();
    await runner('task.setNotes', { args: { notes: 'n' }, tasks: ['t1'] });
    await runner('task.setFlag', { args: { field: 'inbox', value: true }, tasks: ['t1', 't2'] });
    expect(ran).toEqual([
      'task.setNotes {"notes":"n"} on row t1',
      'task.setFlag {"field":"inbox","value":true} on row t1,t2',
    ]);
  });

  it('[CMD-33] ADR 242: a guarded click right after the list’s rows changed is ignored, anywhere; a moment later it runs', async () => {
    const { ran, runner, shift } = setup();
    await runner('task.toggleComplete', { row: 'a', guarded: { input: 'checkbox', at: 1 } });
    shift(true); // the rows changed: "b" slid up, or another device's task arrived
    await runner('task.toggleComplete', { row: 'b', guarded: { input: 'checkbox', at: 1 } });
    await runner('task.toggleComplete', { row: 'c', guarded: { input: 'checkbox', at: 1 } }); // another row, lower down: aimed at the old layout too
    shift(false);
    await runner('task.toggleComplete', { row: 'd', guarded: { input: 'checkbox', at: 1 } }); // later
    expect(ran.filter((r) => !r.startsWith('select'))).toEqual([
      'task.toggleComplete undefined on row a',
      'task.toggleComplete undefined on row d',
    ]);
  });

  it('[CMD-33] [UI-26] ADR 242’s amendment: a swipe asks with when its touch-down picked its row; a click, as it is handled', async () => {
    const { asked, runner } = setup();
    await runner('task.toggleComplete', { row: 'a', guarded: { input: 'swipe', at: 5, pickedAt: 6 } });
    await runner('task.toggleComplete', { row: 'a', guarded: { input: 'checkbox', at: 7 } });
    expect(asked).toEqual([
      ['swipe', 5, 6],
      ['checkbox', 7, undefined],
    ]);
  });

  it('[CMD-33] the guard is only for a control that asks for it', async () => {
    const { ran, runner, shift } = setup();
    await runner('task.toggleComplete', { row: 'a', guarded: { input: 'checkbox', at: 1 } });
    shift(true);
    await runner('tree.collapse', { row: 'b' }); // the chevron: it shows or hides rows, and acts on no task
    expect(ran.filter((r) => !r.startsWith('select'))).toEqual([
      'task.toggleComplete undefined on row a',
      'tree.collapse undefined on row b',
    ]);
  });
});
