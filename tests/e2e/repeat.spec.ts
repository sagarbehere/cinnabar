// A task's repeat (ADR 204): set from the repeat picker by keyboard, skipped and removed from the palette, each step
// saying how the series moved, with Undo.
import { expect, test } from './support/fixtures';
import { storedTask } from './support/device';
import { palette, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row } from './support/rows';
import { pickerSays, screenTitle, toast } from './support/landmarks';

const TASK = 'Call electrician about the inverter'; // do Sun 27 Sep, today
const QUOTED = '“Call electrician about the…”'; // as a title is quoted (`quotedTitle`)

test('[CMD-58] [UI-102] [UI-104] by keyboard: R, a phrase typed and what it would do, Enter; then Skip this one and Remove repeat from the palette', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+7`); // All tasks: the task stays in view as its date moves
  await expect(screenTitle(page)).toHaveText('All tasks');
  await row(page, TASK).click();
  await page.keyboard.press('r');
  await pickerOpen(page, `Repeat ${QUOTED}`);
  await expect(page.getByRole('option', { name: 'Every Sun' })).toBeVisible(); // from its do date
  await page.keyboard.type('every mon');
  const said = pickerSays(page);
  await expect(said).toContainText('Every Mon · Mon 28 Sep, Mon 5 Oct, Mon 12 Oct'); // before Enter: its dates
  await expect(said).toContainText('Do date moves to Mon 28 Sep');
  await expect(page.getByRole('option')).toHaveText(['Every Mon']);
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('Repeats every Mon · do moved to Mon 28 Sep');
  expect((await storedTask(page, TASK))?.do).toBe('2026-09-28');

  await palette(page, 'Skip this one');
  await expect(toast(page)).toContainText(`Skipped ${QUOTED} · next Mon 5 Oct`);
  expect((await storedTask(page, TASK))?.do).toBe('2026-10-05');

  await palette(page, 'Remove repeat');
  await expect(toast(page)).toContainText(`Removed the repeat of ${QUOTED}`);
  await page.keyboard.press(`${mod}+k`);
  await page.keyboard.type('Skip this one');
  await expect(page.getByRole('option', { name: 'Skip this one' })).toHaveCount(0); // nothing left to skip
  await page.keyboard.press('Escape');
  await page.keyboard.press(`${mod}+z`); // the removal undone: it repeats again
  await palette(page, 'Skip this one');
  await expect(toast(page)).toContainText('next Mon 12 Oct');
});
