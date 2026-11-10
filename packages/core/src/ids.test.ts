import { asPropId } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { builtinViewId, doneCopyId, seedRowId, settingId, taskOptionId, taskPropId, taskTagId } from './ids';
import { testCore } from './testing';

// R-55, docs/architecture.md §4 rule 8: every formula is permanent once synced. These ids are written
// out, not computed, so a changed formula (or a changed derivation in the adapter: this file also runs
// on Evolu, vitest.config.ts) fails here before it splits a row in two across devices.

describe('deterministic ids are permanent (R-55)', () => {
  it('[DATA-21] a task’s value for a property', async () => {
    const t = await testCore();
    expect(taskPropId(t.ctx, 'task-1', asPropId('prop-1'))).toBe('D8wPYbfS93MgklzaxzuZLg');
  });

  it('[DATA-25] a tag on a task', async () => {
    const t = await testCore();
    expect(taskTagId(t.ctx, 'task-1', 'work')).toBe('OU-MwSFg2Rcs2XYVn6l8WQ');
  });

  it('[DATA-40] a chosen option of a multi-select', async () => {
    const t = await testCore();
    expect(taskOptionId(t.ctx, 'task-1', asPropId('prop-1'), 'opt-1')).toBe('qJAxhu0Re9STHfNMtiYCgQ');
  });

  it('[DATA-27] a synced setting', async () => {
    const t = await testCore();
    expect(settingId(t.ctx, 'week_start')).toBe('BxUlOXecWeI877seI3s-qg');
  });

  it('[DATA-57] a done copy of an occurrence', async () => {
    const t = await testCore();
    expect(doneCopyId(t.ctx, 'task-1', FIXTURE_TODAY)).toBe('w6CXeUfhumGmCZatn5gwhw');
  });

  it('[DATA-56] a subtask’s copy in an occurrence’s', async () => {
    const t = await testCore();
    expect(doneCopyId(t.ctx, 'task-1', FIXTURE_TODAY, 'task-2')).toBe('9jp6FDLFPzsbstgN0DcPvw');
  });

  it('[VIEW-02] a built-in view', async () => {
    const t = await testCore();
    expect(builtinViewId(t.ctx, 'today')).toBe('dWZpXbYRuEMhi6eIOcEW1w');
  });

  it('a seeded row', async () => {
    const t = await testCore();
    expect(seedRowId(t.storage, 'fixture', 0)).toBe('Phjl1ZxHb_bq-VUd_ftExQ');
  });
});
