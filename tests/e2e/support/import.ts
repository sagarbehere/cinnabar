import { expect, type Page } from '@playwright/test';
import { mod } from './keys';
import { toast } from './landmarks';
import { within } from './timing';

/** Imports a file into an empty account through Settings → Data, as a user would ([EXP-02]); resolves once the toast says so. */
export async function importFile(page: Page, file: unknown): Promise<void> {
  await page.keyboard.press(`${mod}+,`);
  const settings = page.getByRole('region', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Data', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await settings.getByRole('button', { name: 'Import into an empty account: choose a file' }).click();
  await (
    await chooser
  ).setFiles({ name: 'export.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(toast(page)).toContainText('Imported', within(30_000));
}
