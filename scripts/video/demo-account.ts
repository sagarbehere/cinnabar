/**
 * The quickstart video's demo account (its storyboard's "The demo account"): its tasks, with dates
 * relative to the recording day, and the export file that holds them, built through core's own operations as the large
 * export is (scripts/large-export.ts), for the app's own import (Settings → Data, [EXP-02]). It never touches an account.
 */
import { DEFAULT_WEEK_START, type IsoDate } from '../../packages/filter/src';
import { parseDateInput } from '../../packages/core/src/dates';
import { exportData, type ExportFile } from '../../packages/core/src/export';
import { createProperty } from '../../packages/core/src/operations/properties';
import { createTask } from '../../packages/core/src/operations/tasks';
import { pinTaskAsView } from '../../packages/core/src/operations/views';
import { findPropertyByKey, loadSchema } from '../../packages/core/src/query';
import { createTestCore, fixedClock } from '../../packages/core/src/testing';
import { inTx } from '../../packages/core/src/tx';
import { seedNewAccount } from '../../packages/core/src/views';

/** A demo task: its parent by title, its dates as words read against the recording day (`friday`, `today`). */
export interface DemoTask {
  title: string;
  parent?: string;
  do?: string;
  due?: string;
  deadline?: string;
  tags?: readonly string[];
  energy?: 'low' | 'medium' | 'high';
  someday?: boolean;
  /** A repeat phrase, as quick entry reads one (`every 3 days`). */
  repeat?: string;
}

/** The Energy property: a choice, shown as a chip on the rows. */
const ENERGY = {
  key: 'energy',
  name: 'Energy',
  type: 'select',
  options: [{ label: 'low' }, { label: 'medium' }, { label: 'high' }],
  showAsChip: true,
} as const;

/**
 * The storyboard's three projects, parents before their subtasks, and dated tasks spread over the coming days (Upcoming's
 * day groups), a Someday task among them. Call the plumber isn't here: the script types it, and later ticks it.
 */
export const DEMO_TASKS: readonly DemoTask[] = [
  { title: 'Renovate the kitchen' },
  { title: 'Choose the tiles', parent: 'Renovate the kitchen' },
  { title: 'Get three quotes', parent: 'Choose the tiles', do: 'today', tags: ['calls'], energy: 'medium' },
  { title: 'Visit the showroom', parent: 'Choose the tiles', do: 'saturday', tags: ['errands'], energy: 'high' },
  { title: 'Book the electrician', parent: 'Renovate the kitchen', do: 'today', tags: ['calls'], energy: 'low' },
  { title: 'Order the cabinets', parent: 'Renovate the kitchen', do: 'today', due: 'thursday', deadline: 'friday' },
  { title: 'Launch the newsletter' },
  { title: 'Write the first issue', parent: 'Launch the newsletter', do: 'today' },
  { title: 'Outline', parent: 'Write the first issue', energy: 'high' },
  { title: 'Draft', parent: 'Write the first issue', do: 'monday', energy: 'high' },
  { title: 'Edit', parent: 'Write the first issue', do: 'tuesday' },
  { title: 'Pick a name', parent: 'Launch the newsletter', energy: 'low' },
  { title: 'Home' },
  { title: 'Renew car insurance', parent: 'Home', due: 'tuesday', tags: ['errands'] },
  { title: 'Water the plants', parent: 'Home', do: 'today', repeat: 'every 3 days', energy: 'low' },
  { title: 'Build a herb garden', parent: 'Home', someday: true },
];

/**
 * The social cut's account (docs/video.md, "The social cut"): moving house, as the website's screenshots show it, with
 * a home and finances beside it; three tasks with a deadline this week in three places, each on the task itself (a
 * deadline is inherited: on a parent it would match every subtask), for the filter it saves as a view. Its dates are relative to the recording day, since the assistant it asks reads the real clock.
 */
export const MOVE_HOUSE_TASKS: readonly DemoTask[] = [
  { title: 'Move house' },
  { title: 'Before moving day', parent: 'Move house' },
  { title: 'Book the moving van', parent: 'Before moving day', do: 'today', deadline: 'saturday', energy: 'medium' },
  { title: 'Pack the kitchen', parent: 'Before moving day' },
  { title: 'Buy boxes and tape', parent: 'Pack the kitchen', do: 'today', tags: ['errands'], energy: 'low' },
  { title: 'Wrap the glasses', parent: 'Pack the kitchen', energy: 'medium' },
  { title: 'Move the internet contract', parent: 'Move house', deadline: 'friday', tags: ['calls'] },
  { title: 'Change address at the bank', parent: 'Move house', energy: 'low' },
  { title: 'Home' },
  { title: 'Water the plants', parent: 'Home', do: 'today', repeat: 'every 3 days', energy: 'low' },
  { title: 'Fix the dripping tap', parent: 'Home', energy: 'high' },
  { title: 'Finances' },
  { title: 'File the tax return', parent: 'Finances', deadline: 'thursday', energy: 'high' },
];

/** A date word read against `today` as the app reads it in a date picker ([CMD-21]); a word it can't read throws. */
export function demoDate(word: string, today: IsoDate): IsoDate {
  const date = parseDateInput(word, today, DEFAULT_WEEK_START);
  if (!date) throw new Error(`demo account: “${word}” isn't a date`);
  return date;
}

/**
 * The export file of a new account holding the demo tasks, as made on `today` (the recording day, `?today=`), each task
 * of `pinned` pinned as a view in the sidebar ([VIEW-05], ungrouped).
 */
export async function demoExport(
  today: IsoDate,
  tasks: readonly DemoTask[] = DEMO_TASKS,
  pinned: readonly string[] = [],
): Promise<ExportFile> {
  const { ctx } = createTestCore({ device: 'demo', clock: fixedClock(today) });
  await seedNewAccount(ctx);
  await inTx(ctx, async (tx) => void (await createProperty(tx, ctx, await loadSchema(ctx), ENERGY)));
  const ids = new Map<string, string>();
  for (const t of tasks) {
    const schema = await loadSchema(ctx);
    const energy = findPropertyByKey(schema, ENERGY.key, { flagged: false });
    const option = t.energy && energy?.options.find((o) => o.label === t.energy);
    const parentId = t.parent === undefined ? null : ids.get(t.parent);
    if (parentId === undefined) throw new Error(`demo account: “${t.parent}” comes after “${t.title}”`);
    const at = (w: string | undefined) => (w === undefined ? null : demoDate(w, today));
    await inTx(ctx, async (tx) => {
      const made = await createTask(tx, ctx, schema, {
        title: t.title,
        parentId,
        ...(parentId === null ? { inbox: false } : {}),
        do_date: at(t.do),
        due_date: at(t.due),
        deadline: at(t.deadline),
        tags: t.tags ?? [],
        props: option ? { [ENERGY.key]: option.id } : {},
        ...(t.someday ? { someday: true } : {}),
        ...(t.repeat ? { repeat: { phrase: t.repeat, time: null } } : {}),
      });
      ids.set(t.title, made.id);
    });
  }
  for (const title of pinned) {
    const taskId = ids.get(title);
    if (taskId === undefined) throw new Error(`demo account: no task “${title}” to pin`);
    await inTx(
      ctx,
      async (tx) => void (await pinTaskAsView(tx, ctx, await loadSchema(ctx), { taskId, groupId: null })),
    );
  }
  return exportData(ctx);
}
