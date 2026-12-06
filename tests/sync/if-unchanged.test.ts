import { afterEach, describe, expect, it } from 'vitest';
import { updateTasksIfUnchanged, updateViewIfUnchanged } from '../../packages/core/src/operations/if-unchanged';
import { createView } from '../../packages/core/src/operations/views';
import { readTaskAsRead } from '../../packages/core/src/task-as-read';
import { runOp, type TestCore } from '../../packages/core/src/testing';
import { viewFieldsAsRead } from '../../packages/core/src/view-as-read';
import { getView } from '../../packages/core/src/views';
import { twoReplicas, type TwoReplicas } from './harness';

// [AGENT-23] The agent's stale-edit check on real Evolu replicas (ADR 250 decisions 4 and 17): it refuses a field another
// device changed once this device has heard of it; a change not yet heard is overwritten column by column, as any later
// write is (§4), and a change to another field is kept.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const viewName = async (t: TestCore, id: string) => viewFieldsAsRead(await getView(t.ctx, id), await t.schema()).name;
const title = async (t: TestCore, id: string) => {
  const r = await readTaskAsRead(t.ctx, await t.schema(), id);
  if (r.kind !== 'task') throw new Error(r.kind);
  return r.task.title;
};

describe('[AGENT-23] a stale edit on two devices', () => {
  it('[AGENT-23] a view: refused once the other device’s change has arrived; two fields changed at once both kept', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await runOp(mac, createView, { pinned: false, name: 'Work', filter: { all: [] } });
    await sync.settled();
    await runOp(phone, updateViewIfUnchanged, { id, set: { name: 'Office' }, expected: { name: 'Work' } });
    await sync.settled();
    expect(
      await runOp(mac, updateViewIfUnchanged, { id, set: { name: 'Deep work' }, expected: { name: 'Work' } }),
    ).toEqual([{ id, field: 'name', current: 'Office' }]);
    await sync.concurrently(async () => {
      await runOp(mac, updateViewIfUnchanged, { id, set: { name: 'Deep work' }, expected: { name: 'Office' } });
      await runOp(phone, updateViewIfUnchanged, { id, set: { icon: 'star' }, expected: { icon: null } });
    });
    for (const t of [mac, phone]) {
      expect(await viewName(t, id)).toBe('Deep work');
      expect((await getView(t.ctx, id)).icon).toBe('star');
    }
  });

  it('[AGENT-23] tasks: refused once the change has arrived; one not yet heard is overwritten as any later write', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Plan trip', notes: 'Book early' });
    await sync.settled();
    await runOp(phone, updateTasksIfUnchanged, {
      ids: [id],
      set: { patch: { title: 'Trip to Goa' } },
      expected: { [id]: { title: 'Plan trip' } },
    });
    await sync.settled();
    expect(
      await runOp(mac, updateTasksIfUnchanged, {
        ids: [id],
        set: { patch: { title: 'Trip' } },
        expected: { [id]: { title: 'Plan trip' } },
      }),
    ).toEqual({ stale: [{ id, field: 'title', current: 'Trip to Goa' }] });
    await sync.concurrently(async () => {
      await runOp(mac, updateTasksIfUnchanged, {
        ids: [id],
        set: { patch: { title: 'Trip (mac)' } },
        expected: { [id]: { title: 'Trip to Goa' } },
      });
      await runOp(phone, updateTasksIfUnchanged, {
        ids: [id],
        set: { patch: { title: 'Trip (phone)', someday: true } },
        expected: { [id]: { title: 'Trip to Goa', someday: { value: false, own: null } } },
      });
    });
    const [onMac, onPhone] = [await title(mac, id), await title(phone, id)];
    expect(onMac).toBe(onPhone); // the same field: one write wins on both, neither check saw the other's
    expect(['Trip (mac)', 'Trip (phone)']).toContain(onMac);
  });
});
