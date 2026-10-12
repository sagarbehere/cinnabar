// View operations with no command and no UI (ADR 077 unit e2). The moved writes keep their tests in
// `views.test.ts`; this file covers what the move added.
import { beforeEach, describe, expect, it } from 'vitest';
import { inTx } from '../tasks';
import { createTestCore, type TestCore } from '../testing';
import { seedNewAccount, getView } from '../views';
import { builtinViewId } from '../ids';
import { createSidebarGroup, createView, setViewPinned } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await seedNewAccount(t.ctx);
});

describe('setViewPinned and createSidebarGroup (ADR 077 unit e2)', () => {
  it('[VIEW-16] takes a view out of the sidebar and puts it back, built-in ones too; a view that doesn’t exist is refused', async () => {
    const today = builtinViewId(t.ctx, 'today');
    await inTx(t.ctx, (tx) => setViewPinned(tx, t.ctx, { id: today, pinned: false }));
    expect((await getView(t.ctx, today)).pinned).toBe(false);
    await inTx(t.ctx, (tx) => setViewPinned(tx, t.ctx, { id: today, pinned: true }));
    expect((await getView(t.ctx, today)).pinned).toBe(true);
    await expect(inTx(t.ctx, (tx) => setViewPinned(tx, t.ctx, { id: 'nope', pinned: true }))).rejects.toThrow('That view doesn’t exist.');
  });

  it('[VIEW-05] a sidebar group needs a name', async () => {
    await expect(inTx(t.ctx, async (tx) => void (await createSidebarGroup(tx, t.ctx, { name: '  ' })))).rejects.toThrow('A group needs a name.');
  });
});

describe('a view with SQL SQLite would refuse (ADR 094)', () => {
  it('[FILT-11] [FILT-18] can’t be saved, so its query never reaches the database', async () => {
    const schema = await t.schema();
    await expect(inTx(t.ctx, async (tx) => void (await createView(tx, t.ctx, schema, { pinned: true, name: 'Broken', filter: { sql: 'title = 1 +' } })))).rejects.toThrow('The SQL fragment ends too soon.');
    await expect(inTx(t.ctx, async (tx) => void (await createView(tx, t.ctx, schema, { pinned: true, name: 'Count', filter: { sql: 'count(*) > 1' } })))).rejects.toThrow(/count\(\) adds up rows/);
  });
});
