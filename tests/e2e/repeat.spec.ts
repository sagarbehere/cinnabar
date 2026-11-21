// A task's repeat (ADR 204): set from the repeat picker by keyboard, skipped and removed from the palette, each step
// saying how the series moved, with Undo.
import { expect, test } from './support/fixtures';
import { storedTask } from './support/device';
import { entryOpen, palette, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { queueIdle } from './support/queue';
import { row, taskPane } from './support/rows';
import { pickerSays, screenTitle, settings, toast } from './support/landmarks';

const TASK = 'Call electrician about the inverter'; // do Sun 27 Sep, today
const QUOTED = '“Call electrician about the…”'; // as a title is quoted (`quotedTitle`)

test('[CMD-58] [UI-102] [UI-104] by keyboard: R, a phrase typed and what it would do, Enter; then Skip this one and Remove repeat from the palette', async ({
  app: page,
}) => {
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
  await expect(page.getByRole('option')).toHaveText(['Every Mon', 'Custom…']);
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
  await queueIdle(page); // the undo and its refresh done: at load 40 they outlasted the expect's wait (FLAKY in the full run of bb409a7)
  // the change signal can arrive after the queue is idle (FLAKY again in the full run of 1fd13fc, load 40): its row says it repeats once reloaded
  await expect(row(page, TASK).getByRole('img', { name: /^Repeats every Mon/ })).toBeVisible();
  await page.keyboard.press(`${mod}+k`);
  await page.keyboard.type('Skip this one');
  await expect(page.getByRole('option', { name: 'Skip this one' })).toBeVisible(); // the palette's list follows the row the refresh loaded
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('next Mon 12 Oct');
});

test('[UI-102] [CMD-28] the builder by keyboard: Custom… on what was typed, a day turned on in its row, Repeat; Esc goes back to the picker first', async ({
  app: page,
}) => {
  await page.keyboard.press(`${mod}+7`);
  await row(page, TASK).click();
  await page.keyboard.press('r');
  await pickerOpen(page, `Repeat ${QUOTED}`);
  await page.keyboard.type('every 2 weeks on tue');
  await page.keyboard.press('ArrowDown'); // Custom…, under the phrase's row: in one burst with the typing (B-135)
  await page.keyboard.press('Enter');
  const builder = page.getByRole('dialog', { name: `Custom repeat for ${QUOTED}` });
  const line = builder.getByRole('textbox', { name: 'Repeat' });
  await expect(line).toHaveValue('every 2 weeks on Tue');
  await page.keyboard.press('Escape'); // Back: the picker again
  await pickerOpen(page, `Repeat ${QUOTED}`);
  await page.keyboard.type('every 2 weeks on tue');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(line).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab'); // the number, every, then the week's days: one stop
  await expect(builder.getByRole('button', { name: 'Tuesday' })).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(line).toHaveValue('every 2 weeks on Tue and Fri');
  await expect(pickerSays(page)).toContainText('Every 2 weeks on Tue and Fri · Tue 29 Sep, Fri 2 Oct, Tue 13 Oct');
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab'); // Counted, Repeats, Ends, Back, Repeat
  await expect(builder.getByRole('button', { name: /^Repeat/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('Repeats every 2 weeks on Tue and Fri · do moved to Tue 29 Sep');
  await expect(builder).toBeHidden();
});

test('@phone [UI-102] [UI-89] the builder by touch: it opens with no field focused; Custom…, a day tapped, Repeat', async ({
  app: page,
}) => {
  await row(page, 'Send invoice').tap();
  await palette(page, 'Repeat…');
  await page.getByRole('option', { name: 'Custom…' }).tap();
  const builder = page.getByRole('dialog', { name: /^Custom repeat for/ });
  await expect(builder).toBeFocused(); // the form, not the phrase line: no keyboard over the controls (R-467, D150)
  await builder.getByRole('button', { name: 'Wednesday' }).tap();
  await expect(builder.getByRole('textbox', { name: 'Repeat' })).toHaveValue(/and Wed|Wed and/);
  await builder.getByRole('button', { name: /^Repeat/ }).tap();
  await expect(toast(page)).toContainText('Repeats every');
});

test('[UI-102] [UI-47] the builder’s Ends on calendar takes its own keys: PageDown a month on, Enter the day (review F1 of 11bf749)', async ({
  app: page,
}) => {
  await page.keyboard.press(`${mod}+7`);
  await row(page, TASK).click();
  await page.keyboard.press('r');
  await pickerOpen(page, `Repeat ${QUOTED}`);
  await page.keyboard.type('every day');
  await page.keyboard.press('ArrowDown'); // Custom…
  await page.keyboard.press('Enter');
  const builder = page.getByRole('dialog', { name: `Custom repeat for ${QUOTED}` });
  await builder.getByRole('group', { name: 'Ends' }).getByRole('button', { name: 'on', exact: true }).click();
  const heading = builder.locator('.dp-heading');
  await expect(heading).toHaveText('September 2027'); // a year after the anchor's day
  await page.keyboard.press('Tab'); // into the calendar, on its day
  await page.keyboard.press('PageDown');
  await expect(heading).toHaveText('October 2027');
  await page.keyboard.press('Enter');
  await expect(builder.getByRole('textbox', { name: 'Repeat' })).toHaveValue('every day until 27 Oct 2027');
});

test('[UI-103] [UI-50] [CMD-58] the pane’s Repeat row opens the picker and says what comes next; the row’s menu skips; a done occurrence’s pane opens its series', async ({
  app: page,
}) => {
  await page.keyboard.press(`${mod}+7`); // All tasks
  await expect(screenTitle(page)).toHaveText('All tasks');
  await row(page, TASK).dblclick();
  const pane = taskPane(page);
  await pane.getByRole('button', { name: 'Add repeat' }).click();
  await pickerOpen(page, `Repeat ${QUOTED}`);
  await page.keyboard.type('every mon');
  await page.keyboard.press('Enter');
  await expect(pane.getByRole('button', { name: 'Every Mon' })).toBeVisible();
  await expect(pane).toContainText('Next after this: Mon 5 Oct'); // its do date moved to Mon 28 Sep
  await row(page, TASK).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Task actions' });
  await expect(menu.getByRole('menuitem', { name: /Remove repeat/ })).toBeVisible();
  await menu.getByRole('menuitem', { name: /Skip this one/ }).click();
  await expect(toast(page)).toContainText(`Skipped ${QUOTED} · next Mon 5 Oct`);
  await expect(pane).toContainText('Next after this: Mon 12 Oct');

  await page.keyboard.press('x'); // completed: its done occurrence goes to the Logbook
  await expect(toast(page)).toContainText('next Mon 12 Oct');
  await page.keyboard.press(`${mod}+6`); // the Logbook
  await expect(screenTitle(page)).toHaveText('Logbook');
  await row(page, TASK).dblclick();
  const series = pane.getByRole('button', { name: `Done occurrence of ${QUOTED}` });
  await series.click();
  await expect(pane.getByRole('button', { name: 'Every Mon' })).toBeVisible(); // the series, open though the Logbook doesn't show it
  await expect(pane).toContainText('Next after this: Mon 19 Oct');
});

test('@phone [UI-103] [UI-84] [UI-89] the task’s screen: its Repeat row a tap target, its “⋯” with Skip this one and Remove repeat', async ({
  app: page,
}) => {
  await row(page, 'Send invoice').tap(); // [UI-84] its screen
  const screen = taskPane(page);
  await screen.getByRole('button', { name: 'Add repeat' }).tap();
  await pickerOpen(page, 'Repeat “Send invoice”');
  await page.keyboard.type('every mon');
  await page.getByRole('option', { name: 'Every Mon' }).tap();
  await expect(screen.getByRole('button', { name: 'Every Mon' })).toBeVisible();
  await screen.getByRole('button', { name: 'Task actions' }).tap();
  const menu = page.getByRole('menu', { name: 'Task actions' });
  await expect(menu.getByRole('menuitem')).toHaveText([
    /New subtask/,
    /Move to/,
    /Skip this one/,
    /Remove repeat/,
    /Delete task/,
  ]);
  await menu.getByRole('menuitem', { name: /Skip this one/ }).tap();
  await expect(toast(page)).toContainText('Skipped “Send invoice” · next');
});

test('[CMD-60] [UI-68] [UI-70] [CMD-44] typed with a new task: the line says the repeat and its date, a refused one blocks Enter; in its row, its tint removed removes it', async ({
  app: page,
}) => {
  await page.keyboard.press(`${mod}+7`); // All tasks: the new task stays in view
  await expect(screenTitle(page)).toHaveText('All tasks');
  await page.keyboard.press(`${mod}+N`);
  const input = await entryOpen(page);
  const summary = page.locator('.qe-summary');
  await page.keyboard.type('Water plants every mon until 1 sep 2026');
  await expect(summary).toContainText('“every Mon until 1 Sep 2026” ends before its first date.');
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue('Water plants every mon until 1 sep 2026'); // nothing made
  await input.fill('Water plants every mon 5pm');
  await expect(summary).toHaveText('Creates “Water plants” · Do Mon 28 Sep 17:00 · Repeats every Mon');
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('Repeats every Mon');
  await expect.poll(() => storedTask(page, 'Water plants')).toMatchObject({ do: '2026-09-28', times: { do: '17:00' } });
  await expect(row(page, 'Water plants').getByRole('img', { name: 'Repeats every Mon' })).toBeVisible();

  await row(page, 'Water plants').locator('.title').click();
  await page.keyboard.press('Enter');
  const tints = page.locator('.qe-own-tint');
  await expect(tints).toHaveText(['Mon 28 Sep 17:00', 'every Mon']);
  await page.keyboard.press('ArrowRight'); // the selected title collapses to its end
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(tints.nth(1)).toHaveClass(/\bon\b/);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Water plants').getByRole('img', { name: 'Repeats every Mon' })).toHaveCount(0);
  expect(await storedTask(page, 'Water plants')).toMatchObject({ do: '2026-09-28' });
});

test('[CMD-60] [UI-68] [CMD-27] the line is worked out again where the row moves: Tab under a task with a due date repeats from it', async ({
  app: page,
}) => {
  await page.keyboard.press(`${mod}+7`); // All tasks
  await expect(screenTitle(page)).toHaveText('All tasks');
  await page.keyboard.press(`${mod}+N`);
  await entryOpen(page);
  await page.keyboard.type('Taxes due fri');
  await page.keyboard.press('Shift+Enter'); // made; the next row on its level
  await expect(row(page, 'Taxes')).toBeVisible();
  const summary = page.locator('.qe-summary');
  await page.keyboard.type('Collect receipts every week');
  await expect(summary).toHaveText('Creates “Collect receipts” · Do Sun 27 Sep · Repeats every Sun'); // top level: from today
  await page.keyboard.press('Tab'); // under Taxes, due Fri 2 Oct
  await expect(summary).toHaveText('Creates “Collect receipts” · Due Fri 2 Oct · Repeats every Fri from due');
});

test('[UI-22] [DATA-62] [CMD-59] Workdays by keyboard: Sunday on, Friday off; a repeat typed on a weekday then follows them (ADR 210)', async ({
  app: page,
}) => {
  await page.keyboard.press(`${mod}+,`);
  const screen = settings(page);
  const days = screen.getByRole('group', { name: 'Workdays' });
  await expect(days.getByRole('button', { pressed: true })).toHaveText(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']); // until set
  await screen.getByRole('combobox', { name: 'Week starts on' }).focus();
  for (let i = 0; i < 7; i++) await page.keyboard.press('Tab'); // the days, Monday to Sunday
  await expect(days.getByRole('button', { name: 'Sunday' })).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(days.getByRole('button', { name: 'Friday' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(days.getByRole('button', { pressed: true })).toHaveText(['Mon', 'Tue', 'Wed', 'Thu', 'Sun']);
  await page.keyboard.press('Escape');
  await expect(screen).toBeHidden();

  await page.keyboard.press(`${mod}+7`);
  await row(page, TASK).click();
  await page.keyboard.press('r');
  await pickerOpen(page, `Repeat ${QUOTED}`);
  await page.keyboard.type('every weekday');
  await expect(pickerSays(page)).toContainText('Every workday · Sun 27 Sep, Mon 28 Sep, Tue 29 Sep'); // Sunday is one now: the task stays
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('Repeats every workday');
});
