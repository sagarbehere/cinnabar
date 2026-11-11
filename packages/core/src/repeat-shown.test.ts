import { addDays, parseFilter } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { completeTasks } from './operations/tasks';
import { setRepeat } from './operations/repeats';
import { queryTasks } from './query';
import { repeatShown } from './repeat-shown';
import { createTestCore, repeatStored, runOp, writtenElsewhere, type TestCore } from './testing';
import { seedNewAccount } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore(); // today is FIXTURE_TODAY, a Sunday
  await seedNewAccount(t.ctx);
});

const rows = async (text?: string) => {
  const schema = await t.schema();
  const r = text === undefined ? undefined : parseFilter(text, schema.filter);
  if (r && !r.ok) throw new Error(r.error.message);
  return queryTasks(t.ctx, schema, r ? { filter: r.filter } : {});
};
const titles = async (text: string) => (await rows(text)).map((r) => r.title).sort();
const shownOf = async (title: string) => {
  const row = (await rows()).find((r) => r.title === title);
  return row && repeatShown(row);
};

describe('a repeat as shown', () => {
  it('[FILT-24] `repeats` is yes for a task with a repeat, read or not, and no for a done occurrence; `!repeats` the rest', async () => {
    const water = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await runOp(t, setRepeat, { ids: [water], phrase: 'every sun' });
    const odd = await t.task({ title: 'Old import' });
    await repeatStored(t, odd, 'FREQ=FORTNIGHTLY'); // another version's rule: can't be read, still a repeat
    await t.task({ title: 'Buy milk' });
    await runOp(t, completeTasks, { ids: [water], subtasks: 'only-this' }); // its done occurrence: a copy without a repeat
    expect(await titles('repeats')).toEqual(['Old import', 'Water plants']);
    expect(await titles('!repeats')).toEqual(['Buy milk', 'Water plants']); // the done occurrence
    expect((await rows('repeats')).map((r) => r.repeats)).toEqual([true, true]); // decoded as a yes/no
    expect((await rows('!repeats')).map((r) => r.repeats)).toEqual([false, false]);
  });

  it('[UI-103] ↻ says the repeat, that it can’t be read, or that the row is a done occurrence; nothing on another task', async () => {
    const water = await t.task({ title: 'Water plants', do_date: addDays(FIXTURE_TODAY, 1) });
    await runOp(t, setRepeat, { ids: [water], phrase: 'every mon and wed' });
    expect(await shownOf('Water plants')).toEqual({ kind: 'repeats', label: 'Repeats every Mon and Wed' });
    const rent = await t.task({ title: 'Pay rent', due_date: addDays(FIXTURE_TODAY, 4) });
    await runOp(t, setRepeat, { ids: [rent], phrase: 'every month from due' });
    expect(await shownOf('Pay rent')).toEqual({ kind: 'repeats', label: 'Repeats every month on the 1st from due' });
    const odd = await t.task({ title: 'Old import' });
    await repeatStored(t, odd, 'FREQ=FORTNIGHTLY');
    expect(await shownOf('Old import')).toEqual({ kind: 'unreadable', label: 'Repeat can’t be read' });
    await t.task({ title: 'Buy milk' });
    expect(await shownOf('Buy milk')).toBeNull();
    await runOp(t, completeTasks, { ids: [water], subtasks: 'only-this' });
    const done = (await rows('done')).find((r) => r.title === 'Water plants');
    expect(done && repeatShown(done)).toEqual({ kind: 'occurrence', label: 'Done occurrence of a repeating task' });
  });

  it('[UI-103] a subtask’s done copy and a reopened occurrence show no ↻', async () => {
    const sub = await t.task({ title: 'Repot', status: 'done' });
    await writtenElsewhere(t, 'task', sub, { repeat_of: 'series', repeat_date: addDays(FIXTURE_TODAY, -7), copy_of: 'a-subtask' }); // a subtask's copy
    expect(await shownOf('Repot')).toBeNull();
    const reopened = await t.task({ title: 'Water plants' });
    await writtenElsewhere(t, 'task', reopened, { repeat_of: 'series', repeat_date: addDays(FIXTURE_TODAY, -7) }); // open again
    expect(await shownOf('Water plants')).toBeNull();
  });
});
