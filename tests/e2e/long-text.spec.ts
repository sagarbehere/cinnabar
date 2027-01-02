// [UI-05] [UI-75] A Long text property: written in a box of several lines in the panes, cut short as a row's chip.
import { expect, test } from './support/fixtures';
import { storedTask, syncedChange } from './support/device';
import { row, taskPane } from './support/rows';

test('[UI-05] [UI-75] a long text property is written over several lines, keeps its line breaks, and is cut short on its row', async ({
  app: page,
}) => {
  await syncedChange(page, { property: 'waiting_on', values: { type: 'long_text', show_as_chip: 1 } }); // the fixture's text property
  await row(page, 'Send invoice').dblclick();
  const box = taskPane(page).getByRole('textbox', { name: 'Waiting on' });
  const notes = taskPane(page).getByRole('textbox', { name: 'Notes' });
  await box.click();
  await page.keyboard.type('Compare the 2026 and 2027 rules for a sole trader, and list only what changes.');
  await page.keyboard.press('Enter'); // a new line, not a save
  await page.keyboard.press('Enter');
  await page.keyboard.type('Name your sources.');
  const text = 'Compare the 2026 and 2027 rules for a sole trader, and list only what changes.\n\nName your sources.';
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(text);
  // the pane's whole width, as the notes, and tall enough to show all of it
  const shape = (el: HTMLElement) => ({ width: el.offsetWidth, hidden: el.scrollHeight - el.clientHeight });
  expect((await box.evaluate(shape)).width).toBe((await notes.evaluate(shape)).width);
  expect((await box.evaluate(shape)).hidden).toBeLessThanOrEqual(1);
  await notes.click(); // leaving the box saves
  await expect.poll(async () => (await storedTask(page, 'Send invoice'))?.props).toMatchObject({ waiting_on: text });
  await expect(box).toHaveValue(text);
  const chip = row(page, 'Send invoice').locator('.chip', { hasText: 'Compare the 2026' });
  await expect(chip).toBeVisible();
  const cut = await chip.evaluate((el: HTMLElement) => ({
    width: el.offsetWidth,
    cut: el.scrollWidth > el.clientWidth,
  }));
  expect(cut.width).toBeLessThanOrEqual(240);
  expect(cut.cut).toBe(true);
});
