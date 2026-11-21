import { afterEach, describe, expect, it } from 'vitest';
import { builtinViewId } from '../../packages/core/src/ids';
import { inTx } from '../../packages/core/src/tx';
import { readTask, runOp, type TestCore } from '../../packages/core/src/testing';
import { changeTags } from '../../packages/core/src/operations/task-lists';
import { moveToView, updateTask } from '../../packages/core/src/operations/tasks';
import { seedNewAccount } from '../../packages/core/src/views';
import { twoReplicas, type TwoReplicas } from './harness';

// [SYNC-06] §4 rule 10, ADR 216: what a decision writes besides the change (the Inbox no, Someday no, the do date cleared)
// is the task's own columns, from the device deciding, in the same step: on real Evolu replicas, each column the later write.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const same = async (id: string) => {
  const [onMac, onPhone] = [await readTask(sync.mac, id), await readTask(sync.phone, id)];
  expect(onPhone).toEqual(onMac);
  return onMac;
};
const inbox = (t: TestCore) => t.task({ title: 'Call the bank', inbox: true });

describe('a decision on one device while the other edits the task (ADR 216)', () => {
  it('[SYNC-06] [DATA-63] a do date given on one device while the other adds a tag: both take it out of the Inbox, both kept', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await inbox(mac);
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, updateTask, { id, patch: { do_date: '2026-10-05' } });
      await inTx(phone.ctx, (tx) => changeTags(tx, phone.ctx, { ids: [id], add: ['calls'] }));
    });
    expect(await same(id)).toMatchObject({ inbox: false, inbox__own: false, do_date: '2026-10-05', tags: ['calls'] });
  });

  it('[SYNC-06] [DATA-64] Someday set on a dated task on one device while the other renames it: in Someday, its date gone, renamed', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Read the book', do_date: '2026-10-05', do_time: '09:00' });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, updateTask, { id, patch: { someday: true } });
      await runOp(phone, updateTask, { id, patch: { title: 'Read the whole book' } });
    });
    expect(await same(id)).toMatchObject({ someday: true, do_date: null, do_time: null, title: 'Read the whole book' });
  });

  it('[SYNC-06] [DROP-05] an Inbox task moved to Anytime on one device while the other gives it a due date: processed, the due date kept', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await seedNewAccount(mac.ctx);
    const id = await inbox(mac);
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, moveToView, { ids: [id], viewId: builtinViewId(mac.ctx, 'anytime') });
      await runOp(phone, updateTask, { id, patch: { due_date: '2026-10-09' } });
    });
    expect(await same(id)).toMatchObject({ inbox: false, due_date: '2026-10-09' });
  });

  // The conflict the ADR's Sync impact names: Inbox: yes on one device, a do date on the other, whose decision writes Inbox
  // no. The flag is one column, the date another: each is the later write's, and neither is read to write the other.
  for (const later of ['date', 'inbox'] as const) {
    it(`[SYNC-06] [DATA-63] Inbox: yes on one device while the other gives the task a date, the ${later === 'date' ? 'date' : 'Inbox'} later: each column the later write's`, async () => {
      sync = await twoReplicas();
      const { mac, phone } = sync;
      const parent = await inbox(mac);
      const id = await mac.task({ title: 'Ask about the loan', parentId: parent }); // in the Inbox by its parent, nothing of its own
      await sync.settled();
      const setInbox = () => runOp(mac, updateTask, { id, patch: { inbox: true } });
      const giveDate = () => runOp(phone, updateTask, { id, patch: { do_date: '2026-10-05' } });
      const [first, second] = later === 'date' ? [setInbox, giveDate] : [giveDate, setInbox];
      await sync.concurrently(async () => {
        await first();
        await second();
      });
      const flagged = later === 'inbox';
      expect(await same(id)).toMatchObject({ inbox: flagged, inbox__own: flagged, do_date: '2026-10-05' });
    });
  }
});
