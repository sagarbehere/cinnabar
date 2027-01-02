// [UI-05] [UI-75] A Long text property: written in a box of several lines in the panes, cut short as a row's chip.
import { expect, test } from './support/fixtures';
import { storedTask, syncedChange } from './support/device';
import { mod } from './support/keys';
import { toast } from './support/landmarks';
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
  // on its row the chip is cut short, and the title keeps its line
  const width = (el: HTMLElement) => ({ width: el.offsetWidth, cut: el.scrollWidth > el.clientWidth });
  const chip = row(page, 'Send invoice').locator('.chip', { hasText: 'Compare the 2026' });
  expect(await chip.evaluate(width)).toEqual({ width: 240, cut: true });
  const trail = await row(page, 'Send invoice').locator('.trail').evaluate(width);
  const parts = await row(page, 'Send invoice')
    .locator('.trail :is(.chip, .tag, .deadline, .count)')
    .evaluateAll((els) => els.reduce((sum, el) => sum + (el as HTMLElement).offsetWidth, 0));
  expect(trail.width - parts).toBeLessThan(80); // the gaps alone: no room held for the text cut off
  // and while the row is edited, its tint the same
  await row(page, 'Send invoice').click();
  await page.keyboard.press('Enter');
  const tint = page.locator('.qe-own-tint', { hasText: 'Compare the 2026' });
  expect((await tint.evaluate(width)).width).toBeLessThanOrEqual(240);
  await page.keyboard.press('Escape');
});

test('[UI-51] [UI-05] a long text set on several tasks at once; the button under its box, pressed while it is typed in, is pressed', async ({
  app: page,
}) => {
  await syncedChange(page, { property: 'waiting_on', values: { type: 'long_text' } });
  await row(page, 'Send invoice').click();
  await row(page, 'Call electrician about the inverter').click({ modifiers: [mod] });
  await page.getByRole('button', { name: '2 selected' }).click();
  const pane = taskPane(page);
  await expect(pane).toContainText('2 tasks selected');
  const box = pane.getByRole('textbox', { name: 'Waiting on' });
  await box.click();
  await page.keyboard.type('One');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Two');
  // a press by place, as a hand makes it: the button must not move when the box is left
  const at = (await pane.getByRole('button', { name: 'Move to…' }).boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height - 3);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toBeVisible();
  for (const task of ['Send invoice', 'Call electrician about the inverter'])
    await expect.poll(async () => (await storedTask(page, task))?.props).toMatchObject({ waiting_on: 'One\nTwo' });
});

test('[UI-72] the toast of a very long text is one line, its Undo whole and working', async ({ app: page }) => {
  await syncedChange(page, { property: 'waiting_on', values: { type: 'long_text' } });
  await row(page, 'Send invoice').dblclick();
  const box = taskPane(page).getByRole('textbox', { name: 'Waiting on' });
  const before = await box.inputValue();
  await box.fill('Compare the two years, list only what changes, and name your sources. '.repeat(20));
  await taskPane(page).getByRole('textbox', { name: 'Notes' }).click();
  await expect(toast(page)).toContainText('Waiting on → Compare the two years, list…');
  const lines = await toast(page)
    .locator('.words')
    .evaluate((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight));
  expect(Math.round(lines)).toBe(1);
  const undo = toast(page).getByRole('button', { name: 'Undo' });
  const fits = (el: HTMLElement) => {
    const [button, toastBox] = [el, el.closest('.toast')!].map((e) => e.getBoundingClientRect());
    return button!.right <= toastBox!.right;
  };
  expect(await undo.evaluate(fits)).toBe(true);
  await undo.click();
  await expect(box).toHaveValue(before);
});
