// The fixture's storage-fault guard (tests/e2e/support/fixtures.ts): a test whose page reports a storage
// fault, or any other storage or sync error (`storage.ts`, ADR 052), fails, as the app writes it; one the dev hook raised on purpose doesn't (storage-faults.spec.ts).
import { ERROR_LOG, FAULT_LOG } from '../../apps/app/src/fault-log';
import { test } from './support/fixtures';
import { storageFault } from './support/device';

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
