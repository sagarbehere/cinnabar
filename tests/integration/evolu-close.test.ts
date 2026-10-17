import { openTestCore } from '@cinnabar/core/testing';
import { expect, it } from 'vitest';
import { closeOpenedEvolu } from '../setup/close-evolu';

it('a test file’s Evolu cores are closed by the setup file: it finds what openTestCore left on the global (R-118)', async () => {
  const t = await openTestCore({ adapter: 'evolu' });
  await t.task({ title: 'Open' });
  await closeOpenedEvolu();
  await expect(t.task({ title: 'After closing' })).rejects.toThrow();
});
