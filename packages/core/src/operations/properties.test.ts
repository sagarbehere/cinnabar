// Property operations with no command and no UI (ADR 077 unit e): what the agent and Settings → Properties both call.
import { beforeEach, describe, expect, it } from 'vitest';
import { inTx } from '../tx';
import { addMockProperties, createTestCore, optionId, type TestCore, runOp, writtenElsewhere } from '../testing';
import { propertyByKey } from '../query';
import { parseValue } from '../values';
import { getView, viewNeedsRepair } from '../views';
import {
  createProperty,
  deleteProperty,
  propertyDefProblem,
  renamePropertyKey,
  updateProperty,
  type RenamedKey,
} from './properties';
import { createView } from './views';
import { setPProperty } from './settings';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await addMockProperties(t);
});

const rename = async (key: string, newKey: string, confirmed?: boolean) => {
  const s = await t.schema();
  const id = s.properties.find((p) => p.key === key)!.id;
  let result: RenamedKey | undefined;
  await inTx(
    t.ctx,
    async (tx) => void (result = await renamePropertyKey(tx, t.ctx, s, { id, key: newKey, confirmed })),
  );
  return result;
};
const keys = async () => (await t.schema()).properties.map((p) => p.key);

describe('renamePropertyKey (ADR 077 unit e)', () => {
  it('[PROP-05] a key no view uses is renamed at once', async () => {
    expect(await rename('energy', 'effort')).toEqual({ renamed: true });
    expect(await keys()).toContain('effort');
  });

  it('[PROP-24] onto a key views use: nothing is written and the views are named; confirmed, it renames and they read this property', async () => {
    const viewId = await runOp(t, createView, {
      name: 'Long ones',
      filter: { sql: 'estimate > 30' },
      chip_props: [],
      pinned: true,
    });
    const s = await t.schema();
    await inTx(t.ctx, (tx) => deleteProperty(tx, t.ctx, s, { id: propertyByKey(s, 'estimate', { flagged: true }).id }));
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
      const id = await runOp(t, createView, { name, filter: { all: [] }, pinned });
      return (await getView(t.ctx, id)).pinned;
    };
    expect([await make('Pinned', true), await make('Not pinned', false)]).toEqual([true, false]);
  });
});

describe('updateProperty checks what it stores (R-94)', () => {
  const idOf = async (key: string) => propertyByKey(await t.schema(), key, { flagged: true }).id;

  it('[PROP-02] two options alike ignoring case and spacing are refused, as an option is found by its label (ADR 212’s third user test)', async () => {
    const id = await idOf('energy');
    await expect(
      runOp(t, updateProperty, { id, edit: { options: [{ label: 'P2' }, { label: 'P3' }, { label: 'P2' }] } }),
    ).rejects.toThrow('Two options can’t both be called “P2”.');
    await expect(
      runOp(t, updateProperty, { id, edit: { options: [{ label: 'High' }, { label: '  high ' }] } }),
    ).rejects.toThrow('Two options can’t both be called “high”.');
    await expect(
      runOp(t, createProperty, {
        key: 'mood',
        name: 'Mood',
        type: 'select',
        options: [{ label: 'Good' }, { label: 'GOOD' }],
      }),
    ).rejects.toThrow('Two options can’t both be called “GOOD”.');
    expect(
      propertyDefProblem({
        key: 'mood',
        name: 'Mood',
        type: 'select',
        options: [{ label: 'Good' }, { label: 'GOOD' }],
      }),
    ).toBeNull(); // an import's check: a backup made before the rule restores
    await runOp(t, updateProperty, { id, edit: { options: [{ label: 'High' }, { label: 'Higher' }] } }); // alike only in part: fine
  });

  it('[PROP-02] [PROP-20] R-507, the owner 2026-11-21: of two options alike restored from a backup, a label typed finds the one it matches exactly, else neither; a label is stored trimmed', async () => {
    const id = await idOf('energy');
    await writtenElsewhere(t, [
      {
        table: 'property_def',
        id,
        values: {
          options: JSON.stringify([
            { id: 'o-a', label: 'High' },
            { id: 'o-b', label: 'high' },
          ]),
        },
      },
    ]); // as a restored backup holds them
    const energy = propertyByKey(await t.schema(), 'energy', { flagged: true });
    expect(['High', 'high', ' high ', 'HIGH', 'hIgh'].map((label) => parseValue(energy, label))).toEqual([
      'o-a',
      'o-b',
      'o-b',
      undefined,
      undefined,
    ]); // typed text is trimmed first
    await runOp(t, createProperty, { key: 'mood', name: ' Mood  ', type: 'select', options: [{ label: '  calm ' }] });
    const mood = propertyByKey(await t.schema(), 'mood', { flagged: true });
    expect([mood.name, mood.options.map((o) => o.label)]).toEqual(['Mood', ['calm']]); // its name too (review F4 of 28e198b)
  });

  it('[DATA-11] an edit to an empty name or an option without a label is refused, in the words creating one uses', async () => {
    const id = await idOf('energy');
    await expect(runOp(t, updateProperty, { id, edit: { name: '  ' } })).rejects.toThrow('A property needs a name.');
    await expect(
      runOp(t, updateProperty, { id, edit: { options: [{ label: 'High' }, { label: ' ' }] } }),
    ).rejects.toThrow('Every option needs a label.');
    expect(propertyDefProblem({ key: 'energy', name: ' ', type: 'select', options: [] })).toBe(
      'A property needs a name.',
    );
  });

  it('[DATA-12] an option’s colour must be one this version draws; an edit that leaves the options alone isn’t refused for one stored', async () => {
    const id = await idOf('energy');
    await expect(
      runOp(t, updateProperty, { id, edit: { options: [{ label: 'High', color: 'purple' }] } }),
    ).rejects.toThrow("An option's colour must be one of red, star, acc, ok, mute; “High” has “purple”.");
    expect(
      propertyDefProblem({ key: 'mood', name: 'Mood', type: 'select', options: [{ label: 'Calm', color: 'teal' }] }),
    ).toMatch(/colour must be one of/);
    expect(
      propertyDefProblem({
        key: 'mood',
        name: 'Mood',
        type: 'select',
        options: [{ label: 'Calm', color: 'ok' }, { label: 'Plain' }],
      }),
    ).toBeNull();
    const [option] = (await t.schema()).properties.find((p) => p.id === id)!.options;
    await writtenElsewhere(t, [
      { table: 'property_def', id, values: { options: JSON.stringify([{ ...option, color: 'teal' }]) } },
    ]); // another client's colour
    await runOp(t, updateProperty, { id, edit: { name: 'Effort' } });
    expect((await t.schema()).properties.find((p) => p.id === id)?.name).toBe('Effort');
    // Relabelling the options, as Settings sends them (each with its colour as stored), keeps that colour; changing it to another is refused.
    await runOp(t, updateProperty, {
      id,
      edit: {
        options: [
          { id: option!.id, label: 'Calm', color: 'teal' },
          { label: 'Busy', color: '' },
        ],
      },
    });
    expect((await t.schema()).properties.find((p) => p.id === id)?.options).toEqual([
      { id: option!.id, label: 'Calm', color: 'teal' },
      { id: expect.any(String), label: 'Busy' },
    ]);
    await expect(
      runOp(t, updateProperty, { id, edit: { options: [{ id: option!.id, label: 'Calm', color: 'plum' }] } }),
    ).rejects.toThrow(/colour must be one of/);
  });

  it('[PROP-26] removing an option tasks hold is refused, naming it and how many; nothing is written', async () => {
    const s = await t.schema();
    const p1 = optionId(s, 'priority', 'P1');
    for (const title of ['a', 'b']) await t.task({ title, props: { priority: p1 } });
    const id = await idOf('priority');
    const kept = propertyByKey(s, 'priority', { flagged: true }).options.filter((o) => o.id !== p1);
    await expect(runOp(t, updateProperty, { id, edit: { options: kept } })).rejects.toThrow(
      '“P1” is set on 2 tasks; change those first.',
    );
    expect(propertyByKey(await t.schema(), 'priority', { flagged: true }).options.map((o) => o.label)).toContain('P1');
  });

  it('[PROP-23] [PROP-22] only a property with a valid key can be set with P', async () => {
    const id = await idOf('energy');
    await writtenElsewhere(t, [{ table: 'property_def', id, values: { key: 'deleted_at' } }]); // flagged: in no task's columns
    await expect(
      inTx(t.ctx, async (tx) => setPProperty(tx, t.ctx, await t.schema(), { id, on: true })),
    ).rejects.toThrow('Only a property with a valid key can be set with P.');
  });

  it('[PROP-22] [DATA-11] an edit checks only what it writes: a flagged key, or a stored blank name, doesn’t refuse a change to the rest', async () => {
    const id = await idOf('energy');
    await writtenElsewhere(t, [{ table: 'property_def', id, values: { key: 'deleted_at', name: '' } }]);
    await runOp(t, updateProperty, { id, edit: { showAsChip: true } });
    await runOp(t, updateProperty, { id, edit: { name: 'Effort' } });
    expect((await t.schema()).flagged).toEqual([
      expect.objectContaining({ key: 'deleted_at', name: 'Effort', show_as_chip: true }),
    ]);
  });
});
