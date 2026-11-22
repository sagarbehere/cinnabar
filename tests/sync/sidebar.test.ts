import { afterEach, describe, expect, it } from 'vitest';
import { UndoStack } from '../../packages/core/src/commands/undo';
import {
  createSidebarGroup,
  createView,
  deleteSidebarGroup,
  moveSidebarGroup,
  moveView,
  moveViewToGroup,
  renameSidebarGroup,
} from '../../packages/core/src/operations/views';
import { orderKeyProblem } from '../../packages/core/src/ordering';
import { viewSections } from '../../packages/core/src/sidebar-order';
import { runOp, seedThenRepair, type TestCore } from '../../packages/core/src/testing';
import { inTx } from '../../packages/core/src/tx';
import { getView, loadSidebarGroups, loadViews } from '../../packages/core/src/views';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-66] [DATA-67] ADR 218's sync impact: arranging the sidebar on two devices at once, on real Evolu replicas (ADR 049).

let sync: TwoReplicas;
afterEach(() => sync?.close());

async function group(t: TestCore, name: string): Promise<string> {
  let id = '';
  await inTx(t.ctx, async (tx) => void (id = await createSidebarGroup(tx, t.ctx, { name })));
  return id;
}
const view = (t: TestCore, name: string, group: string | null = null) =>
  runOp(t, createView, { name, filter: { all: [] }, sidebar_group_id: group, pinned: true });
/** Each section of the layout of every view, by name: what Settings → Views and the sidebar draw. */
async function layout(t: TestCore): Promise<[string, string[]][]> {
  const all = viewSections(await loadViews(t.ctx), await loadSidebarGroups(t.ctx));
  return all.sections.map((s) => [s.name, s.views.map((v) => v.name)]);
}
async function bothShow(expected: [string, string[]][]) {
  for (const t of [sync.mac, sync.phone]) expect(await layout(t)).toEqual(expected);
}

describe('arranging the sidebar under sync', () => {
  it('[DATA-67] a view moved into a group another device deletes reads as in Saved views on both, and is back in it when the delete is undone', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await seedThenRepair(mac.ctx, { created: true });
    const home = await group(mac, 'Home');
    await view(mac, 'Errands', home);
    await view(mac, 'Loose');
    await sync.settled();
    const loose = (await loadViews(phone.ctx)).find((v) => v.name === 'Loose')!.id;
    const undo = new UndoStack();
    await sync.concurrently(async () => {
      undo.push({ label: 'Deleted', set: await inTx(mac.ctx, (tx) => deleteSidebarGroup(tx, mac.ctx, { id: home })) });
      await inTx(phone.ctx, (tx) => moveViewToGroup(tx, phone.ctx, { id: loose, group: home }));
    });
    await bothShow([['Saved views', ['Errands', 'Loose']]]);
    await undo.undo(mac.ctx);
    await sync.settled();
    await bothShow([['Home', ['Errands', 'Loose']]]);
  });

  it('[DATA-67] a group deleted on one device and renamed and moved on the other comes back, on undo, with the newer name and place', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await seedThenRepair(mac.ctx, { created: true });
    const [home, work] = [await group(mac, 'Home'), await group(mac, 'Work')];
    await view(mac, 'Errands', home);
    await view(mac, 'Standup', work);
    await sync.settled();
    const undo = new UndoStack();
    await sync.concurrently(async () => {
      undo.push({ label: 'Deleted', set: await inTx(mac.ctx, (tx) => deleteSidebarGroup(tx, mac.ctx, { id: home })) });
      await inTx(phone.ctx, async (tx) => {
        await renameSidebarGroup(tx, phone.ctx, { id: home, name: 'Areas' });
        await moveSidebarGroup(tx, phone.ctx, { id: home, position: { after: work } });
      });
    });
    await undo.undo(mac.ctx);
    await sync.settled();
    await bothShow([
      ['Work', ['Standup']],
      ['Areas', ['Errands']],
    ]);
  });

  it('[DATA-66] two devices moving one view to different groups: the later move wins, its group and its key together, alike on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await seedThenRepair(mac.ctx, { created: true });
    const [home, work] = [await group(mac, 'Home'), await group(mac, 'Work')];
    const errands = await view(mac, 'Errands', home);
    const standup = await view(mac, 'Standup', work);
    const loose = await view(mac, 'Loose');
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) =>
        moveViewToGroup(tx, mac.ctx, { id: loose, group: home, position: { before: errands } }),
      );
      await inTx(phone.ctx, (tx) =>
        moveViewToGroup(tx, phone.ctx, { id: loose, group: work, position: { after: standup } }),
      );
    });
    const [onMac, onPhone] = [await getView(mac.ctx, loose), await getView(phone.ctx, loose)];
    expect([onMac.sidebar_group_id, onMac.order_key]).toEqual([onPhone.sidebar_group_id, onPhone.order_key]);
    expect([home, work]).toContain(onMac.sidebar_group_id);
    expect(orderKeyProblem(onMac.order_key)).toBeNull();
    expect(await layout(mac)).toEqual(await layout(phone));
  });

  it('[DATA-66] a view moved to another group on one device and back into its own on the other: the later move wins whole, never a key meant for one group in the other', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await seedThenRepair(mac.ctx, { created: true });
    const [home, work] = [await group(mac, 'Home'), await group(mac, 'Work')];
    const errands = await view(mac, 'Errands', home);
    const garden = await view(mac, 'Garden', home);
    await view(mac, 'Standup', work);
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => moveViewToGroup(tx, mac.ctx, { id: garden, group: work }));
      await inTx(phone.ctx, (tx) =>
        moveViewToGroup(tx, phone.ctx, { id: garden, group: home, position: { before: errands } }),
      );
    });
    await bothShow([
      ['Home', ['Garden', 'Errands']],
      ['Work', ['Standup']],
    ]);
  });

  it('[DATA-66] [TREE-05] two devices moving different rows to the same spot get different keys: one order on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await seedThenRepair(mac.ctx, { created: true });
    const [a, b, c] = [await group(mac, 'A'), await group(mac, 'B'), await group(mac, 'C')];
    const [x, y, z] = [await view(mac, 'X'), await view(mac, 'Y'), await view(mac, 'Z')];
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => moveSidebarGroup(tx, mac.ctx, { id: b, position: { before: a } }));
      await inTx(phone.ctx, (tx) => moveSidebarGroup(tx, phone.ctx, { id: c, position: { before: a } }));
      await inTx(mac.ctx, (tx) => moveView(tx, mac.ctx, { id: y, position: { before: x } }));
      await inTx(phone.ctx, (tx) => moveView(tx, phone.ctx, { id: z, position: { before: x } }));
    });
    for (const t of [mac, phone]) {
      const groups = await loadSidebarGroups(t.ctx);
      expect(new Set(groups.map((g) => g.order_key)).size).toBe(3);
      const saved = (await loadViews(t.ctx)).filter((v) => !v.is_builtin);
      expect(new Set(saved.map((v) => v.order_key)).size).toBe(3);
    }
    expect((await layout(mac)).at(-1)?.[1].at(-1)).toBe('X');
    expect(await layout(mac)).toEqual(await layout(phone));
    expect((await loadSidebarGroups(mac.ctx)).map((g) => g.id)).toEqual(
      (await loadSidebarGroups(phone.ctx)).map((g) => g.id),
    );
  });
});
