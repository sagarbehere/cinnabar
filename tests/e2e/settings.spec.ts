import type { Page } from '@playwright/test';
import { EMPTY_APP, expect, test, loadPage } from './support/fixtures';
import { syncedChange } from './support/device';
import { queueIdle } from './support/queue';
import { importFile } from './support/import';
import { mod } from './support/keys';
import { newViewByText, palette, pickerOpen } from './support/entry';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { SETTINGS_KEPT_HERE } from '../../packages/core/src/local-state';
import { row } from './support/rows';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { NOTIFY_WORDS } from '../../packages/core/src/reminders';
import { optionInUseText } from '../../packages/core/src/properties';
import { settings, toast, WORKING_DIALOG, workingDialog, propertySettings } from './support/landmarks';
import { openSettings, openViewByKey } from './support/screens';

/** Settings → Properties, after deleting Estimate (whose key then stays in any view that used it). */
async function propertiesWithoutEstimate(page: Page) {
  await openSettings(page, 'key');
  const { list, edit } = await propertySettings(page, /Estimate/);
  await edit.getByRole('button', { name: 'Delete…' }).click();
  await edit.getByRole('button', { name: 'Delete Estimate' }).click();
  return { list, edit };
}

test.describe('Settings → Properties, changed on another device', () => {
  // R-11: the selected property's usage and an open type-change question are reloaded by the refresh (ADR 057).
  test('[PROP-09] [PROP-11] the usage and the conversion question follow a value removed elsewhere', async ({
    app: page,
  }) => {
    await openSettings(page, 'key');
    const { edit } = await propertySettings(page, /Energy/);
    await expect(edit).toContainText('Set on 3 tasks');
    await edit.getByRole('combobox', { name: 'Type' }).selectOption('number');
    await expect(edit.getByRole('alert')).toContainText('Converting 3 values to Number');
    await syncedChange(page, {
      value: { title: 'Clean up photo library', property: 'energy' },
      values: { isDeleted: 1 },
    });
    await expect(edit).toContainText('Set on 2 tasks');
    await expect(edit.getByRole('alert')).toContainText('Converting 2 values to Number');
    await edit.getByRole('button', { name: 'Convert values' }).click();
    await expect(edit.getByRole('alert')).toHaveCount(0); // the question goes once the type is changed
    await expect(edit).toContainText('Set on 0 tasks'); // [PROP-10] neither value was a number: both set aside
  });

  test('[PROP-03] [PROP-11] [UI-74] the selected property renamed elsewhere stays selected; deleted elsewhere, the next is selected', async ({
    app: page,
  }) => {
    await openSettings(page, 'key');
    const { list, edit } = await propertySettings(page, /Energy/);
    const heading = edit.getByRole('heading', { level: 2 });
    await expect(heading).toHaveText('Energy');
    await syncedChange(page, { property: 'energy', values: { key: 'vigour' } }); // its key, from another device
    await expect(edit.getByRole('textbox', { name: 'Key in filters' })).toHaveValue('vigour');
    await expect(heading).toHaveText('Energy');
    await expect(edit).toContainText('Set on 3 tasks');
    await syncedChange(page, { property: 'vigour', values: { isDeleted: 1 } });
    await expect(list.getByRole('button', { name: /Energy/ })).toHaveCount(0);
    await expect(list.getByRole('button', { name: /Estimate/ })).toHaveAttribute('aria-current', 'true'); // the one after it
    await expect(heading).toHaveText('Estimate');
    // [UI-74] ↓ moves the cursor and the focus with it, so the next key works too (the cases: list-cursor.test.ts).
    const current = list.locator('[aria-current="true"]');
    const names = (await list.locator('button.item').allInnerTexts()).map((t) => t.split('\n')[0]?.trim());
    const next = names[names.indexOf('Estimate') + 1] as string;
    await current.focus();
    await page.keyboard.press('ArrowDown');
    await expect(heading).toHaveText(next); // [PROP-19] the next of your properties (2026-10-01 Q15)
    await expect(current).toContainText(next);
    await expect(current).toBeFocused();
  });
});

test.describe('settings', () => {
  test('[UI-22] [UI-98] week start, the time format and theme; no version row (ADR 235)', async ({ app: page }) => {
    await openSettings(page, 'key');
    const screen = settings(page);
    await expect(
      page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'General' }),
    ).toHaveAttribute('aria-current', 'page');
    const week = screen.getByRole('combobox', { name: 'Week starts on' });
    await expect(week).toHaveValue('1'); // Monday by default
    await week.selectOption('7');
    await expect(week).toHaveValue('7');
    // [UI-98] 24-hour until chosen; the choice is kept as the synced setting.
    const time = screen.getByRole('combobox', { name: 'Time format' });
    await expect(time).toHaveValue('24h');
    await time.selectOption({ label: '12-hour' });
    await expect(time).toHaveValue('12h');
    await screen.getByRole('combobox', { name: 'Theme' }).selectOption('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(screen.getByText('Version')).toHaveCount(0); // [UI-82] ADR 235: the build is named in Help → About
    await page.keyboard.press('Escape');
    await expect(screen).toBeHidden();
    await expect(page.getByRole('tree')).toBeVisible();
    await openSettings(page, 'key'); // read back from the setting, not the control's own state
    await expect(settings(page).getByRole('combobox', { name: 'Time format' })).toHaveValue('12h');
  });

  test('[UI-120] a setting kept on this device says so in its label, and General says once that the rest apply to every device', async ({
    app: page,
  }) => {
    await openSettings(page, 'key');
    const screen = settings(page);
    await expect(
      screen.getByText('Settings apply to all your devices, except those marked This device.'),
    ).toBeVisible();
    const row = (label: string) =>
      screen.locator('.row').filter({ has: page.locator('span', { hasText: new RegExp(`^${label}`) }) });
    // every row core's catalogue names that General shows here carries the pill (in a browser: no Mac or sync rows)
    const shown = [];
    for (const label of [...SETTINGS_KEPT_HERE.values()].flat())
      if ((await row(label).count()) > 0) {
        shown.push(label);
        await expect(row(label).getByText('This device', { exact: true })).toBeVisible();
      }
    expect(shown).toEqual(['Theme', 'Text size', 'This device’s name']);
    // and no other row has one: the pills on screen are those rows' and the sentence's
    await expect(screen.getByText('This device', { exact: true })).toHaveCount(shown.length + 1);
    for (const synced of ['Week starts on', 'Workdays', 'Time format', 'Home time zone'])
      await expect(row(synced).getByText('This device', { exact: true })).toHaveCount(0);
    // a screen reader tabbing to the control hears it too
    await expect(screen.getByRole('combobox', { name: 'Theme' })).toHaveAttribute(
      'aria-description',
      'Applies to this device only.',
    );
    await expect(screen.getByText(/Only on this device|on every device/)).toHaveCount(0); // no note says where a setting applies
  });

  test('[UI-107] [UI-106] in a browser, Notifications says the web version shows no reminders, and the morning summary’s time is kept in the time format', async ({
    app: page,
  }) => {
    await openSettings(page, 'key');
    const screen = settings(page);
    await screen.getByRole('combobox', { name: 'Time format' }).selectOption('12h');
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Notifications' })
      .click();
    await expect(screen.getByText(NOTIFY_WORDS.browser)).toBeVisible();
    await expect(screen.getByRole('switch', { name: 'Show notifications' })).toHaveCount(0);
    // [UI-120] no setting here is this device's alone in a browser, so no sentence about them
    await expect(screen.getByText(/except those marked/)).toHaveCount(0);
    const morning = screen.getByRole('combobox', { name: 'Morning summary at' });
    await expect(morning).toHaveValue('09:00');
    await morning.selectOption({ label: '9:15 am' }); // every quarter of an hour, in the time format (D146)
    await expect(morning).toHaveValue('09:15');
    await page.keyboard.press('Escape');
    await openSettings(page, 'key'); // read back from the setting
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Notifications' })
      .click();
    await expect(settings(page).getByRole('combobox', { name: 'Morning summary at' })).toHaveValue('09:15');
  });

  test('[CMD-49] "Change theme…" in the palette picks the theme, and Settings shows the choice', async ({
    app: page,
  }) => {
    await palette(page, 'Change theme');
    await pickerOpen(page, 'Theme');
    const options = page.getByRole('option');
    await expect(options).toHaveText(['Follow the system', 'Light', 'Dark']);
    await expect(options.filter({ has: page.locator('.pk-check.on') })).toHaveText(['Follow the system']); // the current one, ticked
    await options.filter({ hasText: 'Dark' }).click();
    await expect(page.getByRole('combobox', { name: 'Theme' })).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await openSettings(page, 'key');
    await expect(settings(page).getByRole('combobox', { name: 'Theme' })).toHaveValue('dark');
  });

  test.describe('in New York', () => {
    test.use({ timezoneId: 'America/New_York' }); // this device's zone, whatever the machine running the test is in

    test('[DATA-42] Set home time zone… by keyboard: this device’s zone first, the account’s ticked; a zone typed and picked, then undone', async ({
      app: page,
    }) => {
      await openSettings(page, 'key');
      await expect(settings(page).getByText('America/New York', { exact: true })).toBeVisible(); // the new account's, this device's
      await page.keyboard.press('Escape');
      await palette(page, 'Set home time zone');
      await pickerOpen(page, 'Home time zone');
      const options = page.getByRole('option');
      await expect(options.first()).toHaveText('America/New York (this device)');
      await expect(options.filter({ has: page.locator('.pk-check.on') })).toHaveText([
        'America/New York (this device)',
      ]);
      await page.keyboard.type('Kolkata'); // Chromium lists it as Asia/Calcutta: found by its current name in every engine
      await page.keyboard.press('Enter');
      await expect(page.getByRole('combobox', { name: 'Home time zone' })).toHaveCount(0);
      await openSettings(page, 'key');
      await expect(settings(page).getByText('Asia/Kolkata', { exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await page.keyboard.press(`${mod}+z`); // one undo step
      await openSettings(page, 'key');
      await expect(settings(page).getByText('America/New York', { exact: true })).toBeVisible();
    });
  });

  test('[CMD-54] [UI-94] Larger text and Smaller text from the palette resize titles and rows by 1px, and the size is kept on this device', async ({
    app: page,
    browserName,
  }) => {
    const title = row(page, 'Send invoice').locator('.title');
    const drawn = async () => ({
      font: await title.evaluate((el) => getComputedStyle(el).fontSize),
      row: Math.round((await row(page, 'Send invoice').boundingBox())?.height ?? 0),
    });
    await expect.poll(drawn).toEqual({ font: '17px', row: 43 }); // the default ([UI-118]); a row grows by its line, 1.35px a pixel
    await palette(page, 'Larger text');
    await expect.poll(drawn).toEqual({ font: '18px', row: 44 });
    for (let i = 0; i < 2; i++) await palette(page, 'Smaller text');
    await expect.poll(drawn).toEqual({ font: '16px', row: 42 });
    test.skip(
      browserName === 'webkit',
      'Playwright’s WebKit gives the page no lasting storage (the “can’t store data permanently” banner), so a reload starts a new account',
    );
    await queueIdle(page); // what was changed is written before the reload (the device name's FLAKY, 014ac68)
    await page.reload();
    await expect.poll(drawn).toEqual({ font: '16px', row: 42 });
  });

  test('[UI-94] [CMD-54] Settings → General’s aA opens the slider: the arrows, Home and End resize the app as it moves, Default goes back to 17px and forgets even a chosen 17, Esc closes it over Settings', async ({
    app: page,
  }) => {
    await openSettings(page, 'key');
    const general = settings(page);
    await expect(general.locator('.text-size')).toHaveText('17 px');
    await general.getByRole('button', { name: 'Text size…' }).click();
    const panel = page.getByRole('dialog', { name: 'Text size' });
    const slider = panel.getByRole('slider', { name: 'Text size' });
    await expect(slider).toBeFocused(); // the arrows move it at once
    await page.keyboard.press('ArrowRight');
    await expect(panel.getByText('18 px')).toBeVisible(); // Settings behind the modal is hidden from the accessibility tree
    await expect
      .poll(() =>
        page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--title-size').trim()),
      )
      .toBe('18');
    await page.keyboard.press('Home');
    await expect(panel.getByText('14 px')).toBeVisible();
    await page.keyboard.press('Tab'); // Default; Enter presses it, not Done (review F3 of 9bd4345)
    await page.keyboard.press('Enter');
    await expect(panel.getByText('17 px')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Default' })).toBeDisabled();
    await page.keyboard.press('ArrowUp');
    await expect(panel.getByText('18 px')).toBeVisible(); // each step kept before the next key (B-72)
    await page.keyboard.press('ArrowDown');
    await expect(panel.getByText('17 px')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Default' })).toBeEnabled(); // a chosen 17 stays a choice (R-270, D73)
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(general.locator('.text-size')).toHaveText('18 px'); // only the innermost thing open closes ([CMD-28])
  });

  test('[CMD-54] Text size… from the palette opens the panel over the list; End is the largest, and Enter is Done, the list taking the keys back', async ({
    app: page,
  }) => {
    await palette(page, 'Text size');
    const panel = page.getByRole('dialog', { name: 'Text size' });
    await expect(panel).toBeVisible();
    await page.keyboard.press('End');
    await expect(panel.getByText('24 px')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(panel).toBeHidden();
    await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', '24px');
    await expect(page.getByRole('tree')).toBeFocused(); // [CMD-32] the list has the keys again (R-266)
  });

  test('[PROP-03] [PROP-04] [PROP-19] [UI-86] your properties come first; a built-in field opens its panel, locked as text (ADR 206); user properties can be created, edited and deleted', async ({
    app: page,
  }) => {
    await openSettings(page);
    const { screen, list } = await propertySettings(page);
    // [PROP-19] Yours first, then the built-in fields, as in Settings → Views.
    await expect(list.locator('.section')).toHaveText(['Yours', 'Built-in']);
    expect(
      await list.evaluate((nav) => {
        const children = [...nav.children];
        const index = (text: string) => children.findIndex((c) => c.textContent?.includes(text));
        return index('New property') < index('Built-in') && index('Priority') < index('New property');
      }),
    ).toBe(true);
    // ADR 206: a built-in field opens its panel: its name and type as text, with why they can't change ([UI-86]: as text a touch reaches)
    const field = screen.getByRole('region', { name: 'Built-in field' });
    await list.getByRole('button', { name: /^Status/ }).click();
    await expect(field.getByRole('heading', { level: 2 })).toHaveText('Status');
    await expect(field).toContainText('can’t be renamed');
    await expect(field.getByRole('textbox')).toHaveCount(0);
    await expect(field.getByRole('checkbox')).toHaveCount(0); // Status is neither inherited nor a chip
    // [PROP-17] …but whether a built-in field is inherited is the user's choice; ↑ goes back to the built-in field before ([PROP-19])
    await list.getByRole('button', { name: /^Deadline/ }).click();
    await expect(field.getByRole('checkbox', { name: 'Deadline inherited by subtasks' })).toBeChecked();
    await expect(field.getByText('/deadline')).toBeVisible(); // [CMD-37] its quick-entry marker
    await page.keyboard.press('ArrowUp');
    await expect(field.getByRole('heading', { level: 2 })).toHaveText('Due date');
    await list.getByRole('button', { name: /^Do date/ }).click();
    await expect(field.getByRole('checkbox', { name: 'Do date inherited by subtasks' })).not.toBeChecked();

    await list.getByRole('button', { name: 'New property' }).click();
    const edit = screen.getByRole('region', { name: 'Edit property' });
    await expect(edit.getByRole('heading', { level: 2 })).toHaveText(/Property \d/);
    const name = edit.getByRole('textbox', { name: 'Name' });
    await name.fill('Energy level');
    await name.press('Enter');
    await expect(edit.getByRole('heading', { level: 2 })).toHaveText('Energy level');
    await expect(list.getByRole('button', { name: /Energy level/ })).toBeVisible();

    await edit.getByRole('button', { name: 'Delete…' }).click();
    await edit.getByRole('button', { name: 'Delete Energy level' }).click();
    await expect(list.getByRole('button', { name: /Energy level/ })).toHaveCount(0);
  });

  test('[PROP-26] an option tasks hold can’t be removed: its × is drawn disabled, says why, and a press shows the refusal; one no task holds can', async ({
    app: page,
  }) => {
    await openSettings(page, 'key');
    const { edit } = await propertySettings(page, /Priority/);
    const p1 = edit.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Remove P1' }) });
    const held = Number((await p1.locator('.count').textContent())?.match(/\d+/)?.[0]);
    expect(held).toBeGreaterThan(0);
    const remove = p1.getByRole('button', { name: 'Remove P1' });
    await expect(remove).toHaveAttribute('aria-disabled', 'true');
    await expect(remove).toHaveAttribute('title', optionInUseText('P1', held));
    await expect(remove).toHaveAccessibleDescription(optionInUseText('P1', held));
    // pressed anyway (a finger has no tooltip, the keyboard reaches it), the refusal says it, and P1 stays
    await remove.focus();
    await page.keyboard.press('Enter');
    await expect(toast(page)).toContainText(optionInUseText('P1', held));
    await expect(remove).toBeVisible();
    await edit.getByRole('button', { name: /Add option/ }).click();
    const added = edit.getByRole('button', { name: /^Remove Option \d+$/ });
    await expect(added).toBeEnabled();
    await expect(added).not.toHaveAttribute('title');
  });

  test('[PROP-08] a type change names the views whose raw SQL uses the key, the key shown as code', async ({
    app: page,
  }) => {
    const editor = await newViewByText(page, 'Calm ones', 'sql:"energy is not null"');
    await expect(editor).toBeHidden();
    await openSettings(page, 'key');
    const { edit } = await propertySettings(page, /Energy/);
    await edit.getByRole('combobox', { name: 'Type' }).selectOption('number');
    const warning = edit.getByRole('alert');
    await expect(warning).toContainText('This view uses energy in raw SQL and may need checking: Calm ones.');
    await expect(warning.locator('code')).toHaveText('energy');
  });

  test('[PROP-23] [CMD-07] "Set with P", by keyboard, moves P to that property and names P after it; off leaves P unbound (ADR 108)', async ({
    app: page,
  }) => {
    /** Settings → Properties with `name` selected: its "Set with P" switch. */
    const switchOf = async (name: string) => {
      await openSettings(page, 'key');
      const { edit } = await propertySettings(page, new RegExp(name));
      return edit.getByRole('switch', { name: `Set ${name} with P` });
    };
    const backToList = async () => {
      await page.keyboard.press('Escape');
      await expect(settings(page)).toHaveCount(0);
      await row(page, 'Send invoice').click();
    };
    expect(await (await switchOf('Priority')).isChecked()).toBe(true); // never set: the property keyed priority
    const energy = await switchOf('Energy');
    await expect(energy).not.toBeChecked();
    await energy.focus();
    await page.keyboard.press('Space');
    await expect(energy).toBeChecked();
    await backToList();
    await page.keyboard.press('p');
    await pickerOpen(page, 'Energy');
    await page.keyboard.press('Escape');
    await page.keyboard.press(`${mod}+k`);
    await expect(page.getByRole('dialog').getByRole('option', { name: /^Energy/ })).toBeVisible(); // P's command, named after its property
    await page.keyboard.press('Escape');

    const off = await switchOf('Energy');
    await off.focus();
    await page.keyboard.press('Space');
    await expect(off).not.toBeChecked();
    await backToList();
    await page.keyboard.press('p'); // unbound, though Priority is there: nothing opens
    await queueIdle(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('[PROP-22] a property whose key the app now reserves is marked in Settings → Properties, and a rename clears it (ADR 069)', async ({
    app: page,
  }) => {
    await openSettings(page, 'key');
    const { screen, list } = await propertySettings(page);
    await syncedChange(page, { property: 'energy', values: { key: 'deleted_at' } }); // as an older device could have stored it
    const energy = list.getByRole('button', { name: /Energy/ });
    await energy.click();
    await expect(screen).toContainText('The app now uses this key; give it a new one.');
    const key = screen.getByRole('textbox', { name: 'Key in filters' });
    await key.fill('energy');
    await key.press('Enter');
    await expect(screen).not.toContainText('The app now uses this key');
  });

  test('[PROP-24] renaming onto a key a view still uses names the view first, the key as code; Rename anyway takes it (ADR 069)', async ({
    app: page,
  }) => {
    const editor = await newViewByText(page, 'Long ones', 'sql:"estimate > 30"');
    await expect(editor).toBeHidden();

    const { list, edit } = await propertiesWithoutEstimate(page);
    await list.getByRole('button', { name: /Energy/ }).click();
    await expect(edit.getByRole('heading', { level: 2 })).toHaveText('Energy'); // the click is queued behind the delete's follow-up (ADR 055)
    const key = edit.getByRole('textbox', { name: 'Key in filters' });
    await key.fill('estimate');
    await key.press('Enter');
    await expect(edit).toContainText('1 view uses estimate and will start using this property: Long ones.');
    await expect(edit.getByRole('alert').locator('code')).toHaveText('estimate'); // the key as code, not between backticks
    await edit.getByRole('button', { name: 'Cancel' }).click(); // Cancel: nothing renamed, the key field back as it was
    await expect(edit).not.toContainText('will start using this property');
    await expect(key).toHaveValue('energy');
    await key.fill('estimate');
    await key.press('Enter');
    await edit.getByRole('button', { name: 'Rename anyway' }).click();
    await expect(edit).not.toContainText('will start using this property');
    await expect(key).toHaveValue('estimate');
  });

  test('[CMD-47] a click in Settings → Properties right after a delete selects what was clicked, not what the delete would select', async ({
    app: page,
  }) => {
    const { list, edit } = await propertiesWithoutEstimate(page);
    await list.getByRole('button', { name: /Energy/ }).click(); // at once: the delete's own follow-up selects the first property
    await queueIdle(page);
    await expect(edit.getByRole('heading', { level: 2 })).toHaveText('Energy');
  });

  test('[UI-53] a refresh keeps a pending delete confirmation and a property name being typed', async ({
    app: page,
  }) => {
    await openSettings(page);
    const { edit } = await propertySettings(page, /Energy/);
    await edit.getByRole('button', { name: 'Delete…' }).click();
    await syncedChange(page);
    await expect(edit.getByRole('button', { name: 'Delete Energy' })).toBeVisible(); // still confirming

    const name = edit.getByRole('textbox', { name: 'Name' });
    await name.click();
    await name.fill('Energy lev');
    await syncedChange(page);
    await expect(name).toHaveValue('Energy lev'); // the half-typed name survives
  });

  test('[EXP-01] export downloads the data as JSON', async ({ app: page }) => {
    await openSettings(page, 'key');
    const screen = settings(page);
    await screen.getByRole('button', { name: 'Data' }).click();
    const download = page.waitForEvent('download');
    await screen.getByRole('button', { name: 'Export all data as JSON' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(
      `${APP_DISPLAY_NAME.toLowerCase().replace(/\s+/g, '-')}-export-${FIXTURE_TODAY}.json`,
    );
  });

  test('[EXP-06] [EXP-07] [EXP-10] importing into an empty account says what it is doing, then how many tasks, views and properties came in; Undo takes them out', async ({
    app: page,
    browser,
  }) => {
    await openSettings(page, 'key');
    const screen = settings(page);
    await screen.getByRole('button', { name: 'Data' }).click();
    const download = page.waitForEvent('download');
    await screen.getByRole('button', { name: 'Export all data as JSON' }).click();
    const file = JSON.parse(
      await (await (await download).createReadStream()).toArray().then((c) => Buffer.concat(c).toString()),
    ) as {
      tables: Record<string, { isDeleted?: number }[]>;
    };
    const live = (t: string) => file.tables[t]!.filter((r) => r.isDeleted !== 1).length;

    // A new install: no seed, so only what the app makes for itself.
    const fresh = await (await browser.newContext()).newPage();
    await loadPage(fresh, EMPTY_APP);
    await expect(fresh.getByRole('button', { name: 'Inbox' })).toBeVisible();
    await openSettings(fresh, 'key');
    const target = settings(fresh);
    await target.getByRole('button', { name: 'Data' }).click();
    // A real button (it looks and acts like one) opens the file chooser.
    const choose = target.getByRole('button', { name: 'Import into an empty account: choose a file' });
    await expect(choose).toHaveText('Choose file…');
    expect(await choose.evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer');
    // [EXP-10] The dialog while it runs: a fixture's import is too quick to wait for, so the page notes what it showed.
    await fresh.evaluate((name) => {
      const shown: string[] = [];
      (window as unknown as { shown: string[] }).shown = shown;
      new MutationObserver(() => {
        for (const el of document.querySelectorAll(`[role=status][aria-label="${name}"]`))
          shown.push(el.textContent?.trim() ?? '');
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    }, WORKING_DIALOG);
    await importFile(fresh, file);
    const shown = await fresh.evaluate(() => (window as unknown as { shown: string[] }).shown);
    expect(
      shown.some(
        (t) =>
          t.startsWith(`Importing ${live('task')} tasks…`) && t.endsWith('This can take a minute. Keep the app open.'),
      ),
    ).toBe(true);
    await expect(workingDialog(fresh)).toHaveCount(0);
    await expect(toast(fresh)).toContainText(
      `Imported ${live('task')} tasks, ${live('view')} views and ${live('property_def')} properties`,
    );
    await expect(toast(fresh)).not.toContainText('updated');

    // [EXP-07] Its Undo removes what it brought in, and the list shows it at once.
    await fresh.keyboard.press('Escape'); // back to the list
    await openViewByKey(fresh, 4); // Anytime: the fixture has tasks there
    await expect(fresh.getByRole('treeitem').first()).toBeVisible();
    await toast(fresh).getByRole('button', { name: 'Undo' }).click();
    await expect(fresh.getByRole('treeitem')).toHaveCount(0);
  });
});
