import { describe, expect, it } from 'vitest';
import { createTestCore, receivedFromNewer } from '../testing';
import { accountIsNewer } from './gate';

describe('the version gate (ADR 250 decision 11)', () => {
  it('(a) an account holding nothing newer is not newer; one a newer device’s change reached is, naming it', async () => {
    const t = createTestCore();
    expect(await accountIsNewer(t.ctx)).toEqual([]);
    receivedFromNewer(t, { table: 'task', id: await t.task({ title: 'Plan trip' }), column: 'flavour', value: 'mint' });
    expect(await accountIsNewer(t.ctx)).toEqual(['task.flavour']);
  });
});
