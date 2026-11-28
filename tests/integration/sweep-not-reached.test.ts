// ADR 186 decision 4: the sweep (`npm run perf:sweep`) runs every palette command in both arrangements, or names it in
// `NOT_REACHED` for the arrangement where it isn't offered. The sweep runs only with a scoped review, so a command gated
// on the arrangement and never excused failed there days after its commit; this holds the table to the registry on
// every commit. The table stays written by hand, since its reasons are words.
import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultRegistry } from '../../packages/core/src/commands/defaults';
import type { CommandContext } from '../../packages/core/src/commands/registry';
import { builtinViewId } from '../../packages/core/src/ids';
import { commandContext, createTestCore, type TestCore } from '../../packages/core/src/testing';
import { getView, seedNewAccount } from '../../packages/core/src/views';
import { NOT_REACHED, type Arrangement } from '../perf/not-reached';

const TASK = 'a-task';

/** Each arrangement as the sweep's browser makes it (`playwright.sweep.config.ts`): a mouse on the desktop, a finger on the phone. */
const POINTER: Record<Arrangement, Partial<CommandContext>> = {
  desktop: { phone: false, finger: false },
  phone: { phone: true, finger: true },
};

/**
 * The states each arrangement reaches that a command's `when` asks about: the list with nothing or a task selected,
 * and the Trash. Only the desktop shows a side pane (the phone's panes are screens, [CMD-50]); only the phone, under a
 * finger, enters the selection mode ([UI-85]).
 */
const STATES: Record<Arrangement, readonly Partial<CommandContext>[]> = {
  desktop: [
    { listShown: true },
    { listShown: true, selection: [TASK] },
    { listShown: true, selection: [TASK], pane: true },
    { trash: { selected: TASK } },
  ],
  phone: [
    { listShown: true },
    { listShown: true, selection: [TASK] },
    { listShown: true, selection: [TASK], selecting: true },
    { trash: { selected: TASK } },
  ],
};

/** The palette commands offered in some state of `arrangement`, on All tasks (the Trash shows no view). */
async function offeredIn(core: TestCore, arrangement: Arrangement): Promise<Set<string>> {
  const registry = createDefaultRegistry();
  const palette = new Set<string>(registry.paletteCommands().map((c) => c.id));
  const view = await getView(core.ctx, builtinViewId(core.ctx, 'all'));
  const offered = STATES[arrangement].flatMap((state) =>
    registry
      .available(commandContext(core, { ...(state.trash ? {} : { view }), ...state, ...POINTER[arrangement] }).ctx)
      .map((c) => c.id),
  );
  return new Set(offered.filter((id) => palette.has(id)));
}

/** The palette commands offered in `here` and never in `there`: those the sweep can't reach in `there`. */
const onlyIn = (here: Set<string>, there: Set<string>) => [...here].filter((id) => !there.has(id)).sort();

/** The table by any id: one the registry doesn't know reads as not excused. */
const EXCUSES: Readonly<Record<string, readonly Arrangement[] | undefined>> = NOT_REACHED;

/** The commands `NOT_REACHED` excuses in `arrangement` alone. */
const excusedOnlyIn = (arrangement: Arrangement) =>
  Object.entries(NOT_REACHED)
    .filter(([, where]) => where.length === 1 && where[0] === arrangement)
    .map(([id]) => id)
    .sort();

describe('the sweep’s excuses, held to the registry (ADR 186)', () => {
  let desktop = new Set<string>();
  let phone = new Set<string>();
  beforeAll(async () => {
    const core = createTestCore();
    await seedNewAccount(core.ctx);
    [desktop, phone] = [await offeredIn(core, 'desktop'), await offeredIn(core, 'phone')];
  });

  it('a palette command offered in one arrangement and never in the other is excused for the other', () => {
    const missing = (only: string[], where: Arrangement) => only.filter((id) => !EXCUSES[id]?.includes(where));
    expect({
      desktop: missing(onlyIn(phone, desktop), 'desktop'),
      phone: missing(onlyIn(desktop, phone), 'phone'),
    }).toEqual({ desktop: [], phone: [] });
  });

  it('a command excused in one arrangement alone is offered only in the other: no stale excuse hides a command the sweep would reach', () => {
    expect({ desktop: excusedOnlyIn('desktop'), phone: excusedOnlyIn('phone') }).toEqual({
      desktop: onlyIn(phone, desktop),
      phone: onlyIn(desktop, phone),
    });
  });

  it('the states reach what the sweep reaches: a view, a selection, the Trash', () => {
    for (const offered of [desktop, phone])
      expect(['view.editFilter', 'task.delete', 'trash.restore'].map((id) => offered.has(id))).toEqual([
        true,
        true,
        true,
      ]);
  });
});
