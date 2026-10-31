// [UI-32] ADR 172's amendment (OQ-27): an iPad keeps the desktop's arrangement, and what a finger presses grows to a
// finger's size there too: a desktop-sized window whose main pointer is a finger.
import { expect, test } from './support/fixtures';
import { sidebar, viewEditor } from './support/landmarks';
import { pastTheSides, smallTargets } from './support/phone';
import { row, taskPane } from './support/rows';

test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

test('[UI-32] an iPad: the desktop’s arrangement, with a finger’s sizes: rows and their press boxes, controls, fields’ text', async ({ app: page }) => {
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-arrangement', 'desktop');
  await expect(root).toHaveAttribute('data-pointer', 'coarse');
  await expect(page.getByRole('navigation').first()).toBeVisible(); // the sidebar: the desktop's layout kept
  const height = async (l: ReturnType<typeof row>) => (await l.boundingBox())!.height;
  expect(await height(row(page, 'Send invoice'))).toBeGreaterThanOrEqual(44);
  const token = (name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
  expect(await token('--press-min')).toBe(await token('--hit-min'));
  expect(await token('--control-h')).toBe(await token('--hit-min'));
});

test('[UI-32] B-78: on an iPad every control of the desktop’s arrangement is a finger’s size: the sidebar, the header, a task’s pane', async ({ app: page }) => {
  expect(await smallTargets(page, { within: 'aside[aria-label=Views], .view-header', scroll: true })).toEqual({ small: [], unjudged: [] });
  await row(page, 'Send invoice').click();
  await page.keyboard.press('Space'); // its pane
  await expect(taskPane(page)).toBeVisible();
  expect(await smallTargets(page, { within: '[aria-label="Task details"]', scroll: true })).toEqual({ small: [], unjudged: [] });
});

test('[UI-66] [UI-32] B-78: on an iPad a tap on a row’s tag is the row’s, as on the phone: it selects the row, and no quick filter opens', async ({ app: page }) => {
  await expect(row(page, 'Call electrician').getByRole('button', { name: '#calls' })).toHaveCount(0); // text, not a link
  await row(page, 'Call electrician').getByText('#calls').tap();
  await expect(row(page, 'Call electrician')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('textbox', { name: 'Quick filter' })).toBeHidden();
});

test.describe('upright', () => {
  test.use({ viewport: { width: 744, height: 1133 } }); // an iPad mini upright, the narrowest

  test('[UI-87] [UI-21] the owner’s iPad check: the view editor’s side column goes below its filter, and every control is on the screen and a finger’s size', async ({ app: page }) => {
    await page.getByRole('button', { name: 'Today' }).click();
    await page.keyboard.press('/');
    const editor = viewEditor(page);
    await expect(editor).toBeVisible();
    await editor.getByRole('tab', { name: 'Builder' }).click();
    const [filter, preview] = await Promise.all([editor.getByRole('region', { name: 'Filter' }).boundingBox(), editor.getByRole('region', { name: 'Live preview' }).boundingBox()]);
    expect(preview!.y).toBeGreaterThan(filter!.y + filter!.height); // below, not beside
    expect(await pastTheSides(page, '[role=form]')).toEqual([]);
    expect(await smallTargets(page, { within: '[role=form]', scroll: true })).toEqual({ small: [], unjudged: [] });
  });

  test('[UI-05] W1, D90: upright a task’s pane hides the sidebar, so the list keeps 320px; it comes back as the pane closes', async ({ app: page }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toBeVisible();
    await expect(sidebar(page)).toBeHidden();
    expect((await page.locator('main').boundingBox())!.width).toBeGreaterThanOrEqual(320);
    await page.keyboard.press('Escape');
    await expect(taskPane(page)).toBeHidden();
    await expect(sidebar(page)).toBeVisible();
  });
});

test.describe('sideways', () => {
  test.use({ viewport: { width: 1133, height: 744 } }); // an iPad mini sideways

  test('[UI-05] W1, D90: sideways the sidebar stays beside a task’s pane, the list over 320px', async ({ app: page }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toBeVisible();
    await expect(sidebar(page)).toBeVisible();
    expect((await page.locator('main').boundingBox())!.width).toBeGreaterThanOrEqual(320);
  });
});
