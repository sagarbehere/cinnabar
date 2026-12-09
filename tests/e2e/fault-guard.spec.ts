// The fixture's storage-fault guard (tests/e2e/support/fixtures.ts): a test whose page reports a storage
// fault, or any other storage or sync error (`storage.ts`, ADR 052), fails, as the app writes it; one the dev hook raised on purpose doesn't (storage-faults.spec.ts).
import { ERROR_LOG, FAULT_LOG } from '../../apps/app/src/fault-log';
import { test } from './support/fixtures';
import { storageFault, storedTask } from './support/device';
import { holdQueue, queueIdle, releaseQueue } from './support/queue';

test.describe('the storage-fault guard', () => {
  test.fail('a fault the page reports fails the test', async ({ app: page }) => {
    await page.evaluate((prefix) => console.error(prefix, 'runtime', 'a fault for the guard’s own test'), FAULT_LOG);
  });

  test.fail(
    'a storage or sync error the page reports fails the test too, though it shows no banner',
    async ({ app: page }) => {
      await page.evaluate((prefix) => console.error(prefix, 'an error for the guard’s own test'), ERROR_LOG);
    },
  );

  test('a fault the dev hook raised on purpose doesn’t', async ({ app: page }) => {
    await storageFault(page, 'runtime');
  });
});

// ADR 186 decision 2: the ceilings judge the app's jobs, so a test's own reads made while a job runs (a poll of
// `storedTask`, a `syncedChange`'s lookups) must not be charged to that job, or a slow machine fails a test for its own polling.
test('the test’s own reads while a job runs are no job’s cost', async ({ app: page }) => {
  await holdQueue(page); // a job running: its cost is counted until it ends
  for (let i = 0; i < 8; i += 1) await storedTask(page, 'A task that isn’t there'); // each reads the schema and the tasks: over 75 queries in all
  await releaseQueue(page);
  await queueIdle(page);
});
