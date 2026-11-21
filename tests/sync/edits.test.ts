import { afterEach, describe, expect, it } from 'vitest';
import { asChanged } from '../../packages/core/src/changed';
import { editTaskInRow } from '../../packages/core/src/operations/tasks';
import { createView, updateView } from '../../packages/core/src/operations/views';
import { readTask, runOp } from '../../packages/core/src/testing';
import { getView } from '../../packages/core/src/views';
import { changedFields, draftOf } from '../../packages/ui/src/logic/view-editor';
import { twoReplicas, type TwoReplicas } from './harness';

// [UI-21] [CMD-44] [SYNC-06] An editor open on one device while another device changes the same view or
// task: Save sends only what this editor changed, so both changes survive (ADR 126, R-110).

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('editors open while another device edits', () => {
  it('[UI-21] [SYNC-06] the view editor: the phone renames the view, the Mac’s editor changes the filter and saves; both survive', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await runOp(mac, createView, { name: 'Deep work', filter: { all: [] }, pinned: true });
    await sync.settled();
    const opened = draftOf(await getView(mac.ctx, id), (await mac.schema()).filter); // the Mac's editor opens
    await runOp(phone, updateView, { id, view: asChanged({ name: 'Focus' }) }); // the phone renames it, and it syncs
    await sync.settled();
    const draft = { ...opened, filter: { field: 'title', op: 'contains', value: 'call' } as const }; // the Mac's edit
    await runOp(mac, updateView, { id, view: changedFields(opened, draft) });
    await sync.settled();
    for (const device of [mac, phone])
      expect(await getView(device.ctx, id)).toMatchObject({ name: 'Focus', filter: draft.filter });
  });

  it('[CMD-44] [SYNC-06] the row editor: the phone renames the task, the Mac’s row edit sets a date; both survive', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    await runOp(phone, editTaskInRow, { id, edit: asChanged({ title: 'Plan the trip' }) });
    await sync.settled();
    await runOp(mac, editTaskInRow, {
      id,
      edit: asChanged({ values: { tags: [], do_date: '2026-10-05', props: {} } }),
    }); // its title untouched: none sent
    await sync.settled();
    for (const device of [mac, phone])
      expect(await readTask(device, id)).toMatchObject({ title: 'Plan the trip', do_date: '2026-10-05' });
  });
});
