// Property operations with no command and no UI (ADR 077 unit e): what the agent and Settings → Properties both call.
import { beforeEach, describe, expect, it } from 'vitest';
import { inTx } from '../tasks';
import { addMockProperties, createTestCore, type TestCore } from '../testing';
import { propertyByKey } from '../properties';
import { getView, viewNeedsRepair } from '../views';
import { deleteProperty, renamePropertyKey, type RenamedKey } from './properties';
import { createView } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await addMockProperties(t);
});

const rename = async (key: string, newKey: string, confirmed?: boolean) => {
  const s = await t.schema();
  const id = s.properties.find((p) => p.key === key)?.id as string;
  let result: RenamedKey | undefined;
  await inTx(t.ctx, async (tx) => void (result = await renamePropertyKey(tx, t.ctx, s, { id, key: newKey, confirmed })));
  return result;
};
const keys = async () => (await t.schema()).properties.map((p) => p.key);

describe('renamePropertyKey (ADR 077 unit e)', () => {
  it('[PROP-05] a key no view uses is renamed at once', async () => {
    expect(await rename('energy', 'effort')).toEqual({ renamed: true });
    expect(await keys()).toContain('effort');
  });

  it('[PROP-24] onto a key views use: nothing is written and the views are named; confirmed, it renames and they read this property', async () => {
    let viewId = '';
    await inTx(t.ctx, async (tx) => void (viewId = await createView(tx, t.ctx, await t.schema(), { name: 'Long ones', filter: { sql: 'estimate > 30' }, chip_props: [], pinned: true })));
    const s = await t.schema();
    await inTx(t.ctx, (tx) => deleteProperty(tx, t.ctx, s, { id: propertyByKey(s, 'estimate').id }));
    expect(await rename('energy', 'estimate')).toEqual({ needsConfirmation: { views: ['Long ones'] } });
    expect(await keys()).toContain('energy');
    expect(await rename('energy', 'estimate', true)).toEqual({ renamed: true });
    expect(await keys()).toContain('estimate');
    expect(viewNeedsRepair(await t.schema(), await getView(t.ctx, viewId))).toBe(false);
  });
});

describe('creating a view (N3, ADR 077 unit e)', () => {
  it('[VIEW-16] [AGENT-13] a new view is pinned only when the caller says so', async () => {
    const make = async (name: string, pinned: boolean) => {
      let id = '';
      await inTx(t.ctx, async (tx) => void (id = await createView(tx, t.ctx, await t.schema(), { name, filter: { all: [] }, pinned })));
      return (await getView(t.ctx, id)).pinned;
    };
    expect([await make('Pinned', true), await make('Not pinned', false)]).toEqual([true, false]);
  });
});
