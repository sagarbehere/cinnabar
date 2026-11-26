import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { row } from './support/rows';
import { entryRow, palette, pickerOpen } from './support/entry';
import { screenTitle, toast, viewEditor, editViewByMenu, propertySettings } from './support/landmarks';
import { openSettings, openViewByKey } from './support/screens';

/** A view (⌘ and its number) grouped by Priority, through the view editor; sorted by title too when `byTitle`. */
async function byPriority(page: Page, o: { key?: string; title?: string; byTitle?: boolean } = {}) {
  await page.keyboard.press(`${mod}+${o.key ?? '2'}`);
  await expect(screenTitle(page)).toHaveText(o.title ?? 'Today');
  await editViewByMenu(page);
  const editor = viewEditor(page);
  await editor.getByRole('combobox', { name: 'Group by' }).selectOption({ label: 'Priority' });
  if (o.byTitle) {
    await editor.getByRole('button', { name: '+ Sort' }).click();
    await editor.getByRole('combobox', { name: 'Sort 1' }).selectOption({ label: 'Title' });
  }
  await editor.getByRole('button', { name: 'Save view' }).click();
  await expect(editor).toBeHidden();
}
const todayByPriority = (page: Page) => byPriority(page);

/** The heading a task's row is drawn under: the nearest heading above it in the list. */
const headingOf = (page: Page, title: string) =>
  page.locator('.heading .group-title, [role=treeitem] .title').evaluateAll((els, t) => {
    let heading: string | null = null;
    for (const el of els) {
      if (el.classList.contains('group-title')) heading = el.textContent?.trim() ?? null;
      else if (el.textContent?.trim() === t) return heading;
    }
    return 'not drawn';
  }, title);

/** The label of the group heading drawn last above the active row (`aria-activedescendant`). */
const activeGroup = (page: Page) =>
  page.evaluate(() => {
    const id = document.querySelector('[role=tree]')?.getAttribute('aria-activedescendant');
    const top = id ? document.getElementById(id)?.getBoundingClientRect().top : undefined;
    if (top === undefined) return null;
    const above = [...document.querySelectorAll('.heading .group-title')].filter(
      (h) => h.getBoundingClientRect().top < top,
    );
    return (
      above
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .at(-1)
        ?.textContent?.trim() ?? null
    );
  });

// ADR 212: Today grouped by Priority. The fixture's Today holds P1 and P2 tasks and tasks with no priority, none at
// P3 or P4 (Sun 27 Sep).
test.describe('a view grouped by a choice property', () => {
  test('[VIEW-18] [UI-21] [UI-43] grouped by Priority: a heading per option that has tasks, in option order, “No value” last', async ({
    app: page,
  }) => {
    await openViewByKey(page, 2);
    await expect(screenTitle(page)).toHaveText('Today');
    await editViewByMenu(page);
    const editor = viewEditor(page);
    const groupBy = editor.getByRole('combobox', { name: 'Group by' });
    await expect(groupBy.getByRole('option')).toContainText([
      'None',
      'Top-level task',
      'Do date',
      'Due date',
      'Deadline',
      'Priority',
      'Energy',
    ]);
    await groupBy.selectOption({ label: 'Priority' });
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(editor).toBeHidden();
    await expect(page.locator('.heading .group-title')).toHaveText(['P1', 'P2', 'No value']);
  });

  test('[UI-21] [VIEW-18] ADR 212’s amendment, point 8: choosing Group: Priority draws the live preview under the list’s headings at once', async ({
    app: page,
  }) => {
    await openViewByKey(page, 2);
    await expect(screenTitle(page)).toHaveText('Today');
    await editViewByMenu(page);
    const editor = viewEditor(page);
    const headings = editor.getByRole('region', { name: 'Live preview' }).locator('.pheading');
    await expect(headings).toHaveCount(0);
    await editor.getByRole('combobox', { name: 'Group by' }).selectOption({ label: 'Priority' });
    await expect.poll(async () => (await headings.allTextContents()).at(0)).toBe('P1');
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(page.locator('.heading .group-title').first()).toHaveText('P1'); // the list's first heading, as the preview's
  });

  test('[VIEW-18] [UI-21] ADR 212’s amendment, point 10: the groups reversed with “No value” first, by the editor’s two choices', async ({
    app: page,
  }) => {
    await todayByPriority(page);
    const headings = () => page.locator('.heading .group-title').allTextContents();
    await expect.poll(async () => (await headings()).at(-1)).toBe('No value');
    const before = await headings();
    await editViewByMenu(page);
    const editor = viewEditor(page);
    await editor.getByRole('combobox', { name: 'Group order' }).selectOption({ index: 1 });
    await editor.getByRole('combobox', { name: 'No value' }).selectOption({ label: 'No value first' });
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect.poll(headings).toEqual(['No value', ...before.slice(0, -1).reverse()]);
  });

  test('[UI-04] [VIEW-18] [CMD-13] ADR 212’s amendment, point 11: the pill’s “by priority” opens Group this view by; Due date regroups at once, its toast names the view, and Undo puts it back; the palette reaches it too, opening on the current grouping', async ({
    app: page,
  }) => {
    await todayByPriority(page);
    await page.getByRole('button', { name: 'by priority' }).click();
    await pickerOpen(page, 'Group this view by');
    const options = page.getByRole('option');
    await expect(options.filter({ has: page.locator('.pk-check.on') })).toHaveText(['Priority']); // the current one, ticked
    await options.filter({ hasText: 'Due date' }).click();
    await expect(toast(page)).toContainText('Today: grouped by due date');
    await expect(page.getByRole('button', { name: 'by due date' })).toBeVisible();
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: 'by priority' })).toBeVisible();
    await palette(page, 'Group by');
    await pickerOpen(page, 'Group this view by');
    // [CMD-13] it opens on the current grouping, so Enter keeps it rather than ungrouping
    await expect(options.filter({ hasText: 'Priority' })).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'by priority' })).toBeVisible();
    await palette(page, 'Group by');
    await pickerOpen(page, 'Group this view by');
    await page.keyboard.press('ArrowDown'); // at once: the list's second highlight a frame later must not undo it
    await expect(options.filter({ hasText: 'Priority' })).not.toHaveAttribute('data-highlighted', '');
    await expect(page.locator('[role="option"][data-highlighted]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await palette(page, 'Group by');
    await pickerOpen(page, 'Group this view by');
    await options.filter({ hasText: 'None' }).click();
    await expect(toast(page)).toContainText('Today: not grouped');
    await expect(page.locator('.heading .group-title')).toHaveCount(0);
  });

  test('[CMD-29] [VIEW-18] [UI-68] N on a P2 task makes a task in P2: its entry row is drawn there, its line says P2 first, and the task takes P2', async ({
    app: page,
  }) => {
    await todayByPriority(page);
    await row(page, 'Headless Node client on VPS').click();
    await page.keyboard.press('n');
    await expect(entryRow(page)).toBeVisible();
    const line = page.locator('.entry .qe-summary');
    await expect(line).toHaveText('Priority P2'); // ADR 212's amendment, point 7: before anything is typed
    await page.keyboard.type('Write the relay notes');
    await expect(line).toHaveText('Creates “Write the relay notes” · Priority P2');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect.poll(() => headingOf(page, 'Write the relay notes')).toBe('P2');
  });

  test('[TREE-06] [VIEW-18] a task dragged into P2’s rows takes P2, its toast says so, and Undo puts it back in P1', async ({
    app: page,
  }) => {
    await todayByPriority(page);
    expect(await headingOf(page, 'Renew car insurance')).toBe('P1');
    const box = (await row(page, 'Renew car insurance').locator('.title').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + box.height / 2 + 12, { steps: 3 });
    const target = (await row(page, 'Headless Node client on VPS').boundingBox())!;
    await page.mouse.move(box.x + 20, target.y + target.height - 4, { steps: 8 });
    await expect(page.locator('.drop-line')).toBeVisible();
    await page.mouse.up();
    await expect(page.getByText('Priority → P2')).toBeVisible(); // the toast, with Undo
    await expect.poll(() => headingOf(page, 'Renew car insurance')).toBe('P2');
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(() => headingOf(page, 'Renew car insurance')).toBe('P1');
  });

  test('[CMD-29] review F1 of 9f0b8a6: ⌘N in a view with no “No value” group makes a task with no priority, not the last group’s', async ({
    app: page,
  }) => {
    await byPriority(page, { key: '3', title: 'Upcoming' });
    await expect(page.locator('.heading .group-title')).not.toContainText(['No value']);
    await page.keyboard.press(`${mod}+n`);
    await page.keyboard.type('Upcoming new');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect.poll(() => headingOf(page, 'Upcoming new')).toBe('No value');
  });

  test('[CMD-29] review F2 of 9f0b8a6: sorted by title, N on a P2 task makes a P2 task', async ({ app: page }) => {
    await byPriority(page, { byTitle: true });
    await row(page, 'Headless Node client on VPS').click();
    await page.keyboard.press('n');
    await page.keyboard.type('Another node task');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Another node task')).toBeVisible();
    await expect.poll(() => headingOf(page, 'Another node task')).toBe('P2');
  });

  test('[VIEW-18] [TREE-06] ADR 212 (a): while dragging every option’s heading is drawn; dropped on the empty P3, the task takes P3', async ({
    app: page,
  }) => {
    await todayByPriority(page); // P1, P2 and "No value": none at P3 or P4
    await expect(page.locator('.heading .group-title')).toHaveText(['P1', 'P2', 'No value']);
    const box = (await row(page, 'Renew car insurance').locator('.title').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + box.height / 2 + 12, { steps: 3 });
    await expect(page.locator('.heading .group-title')).toHaveText(['P1', 'P2', 'P3', 'P4', 'No value']);
    const heading = (await page
      .locator('.heading', { has: page.locator('.group-title', { hasText: /^P3$/ }) })
      .boundingBox())!;
    await page.mouse.move(heading.x + 60, heading.y + heading.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByText('Priority → P3')).toBeVisible();
    await expect.poll(() => headingOf(page, 'Renew car insurance')).toBe('P3');
    await expect(page.locator('.heading .group-title')).toHaveText(['P1', 'P2', 'P3', 'No value']); // P4 gone with the drag
  });

  test('[UI-43] [UI-30] [CMD-55] ADR 212 (b): a heading shows its count and folds by a click; ⌥⇧↓ goes to the next group, ⌥⇧← folds it, a click opens it', async ({
    app: page,
  }) => {
    await todayByPriority(page);
    const p1 = page.locator('.heading', { has: page.locator('.group-title', { hasText: /^P1$/ }) });
    await expect(p1.locator('.group-count')).toHaveText(/^· \d+$/);
    await expect(page.getByRole('heading', { level: 2, name: /^P1, \d+ tasks?$/ })).toBeVisible(); // [UI-30] point 6: a screen reader's heading, its group and count
    const p1Rows = await page.locator('[role=treeitem]').count();
    await p1.getByRole('button').click();
    await expect(p1.getByRole('button')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('heading', { level: 2, name: /^P1, \d+ tasks?, folded$/ })).toBeVisible(); // point 6: the rotor's list says it
    await expect(page.locator('[role=treeitem]')).not.toHaveCount(p1Rows);
    expect(await headingOf(page, 'Renew car insurance')).toBe('not drawn'); // a P1 task, folded away
    await expect(p1.locator('.group-count')).toHaveText(/^· \d+$/); // its heading and count stay
    await p1.getByRole('button').click();
    await expect.poll(() => headingOf(page, 'Renew car insurance')).toBe('P1');
    await row(page, 'Renew car insurance').click();
    await page.keyboard.press('Alt+Shift+ArrowDown'); // Next group: P2's first task
    await expect.poll(() => activeGroup(page)).toBe('P2'); // the active row: a parent drawn in several groups is selected in each (B-172)
    await page.keyboard.press('Alt+Shift+ArrowLeft'); // Fold group: P2
    await expect(
      page.locator('.heading', { has: page.locator('.group-title', { hasText: /^P2$/ }) }).getByRole('button'),
    ).toHaveAttribute('aria-expanded', 'false');
    await page
      .locator('.heading', { has: page.locator('.group-title', { hasText: /^P2$/ }) })
      .getByRole('button')
      .click(); // the heading opens it again
    await expect(
      page.locator('.heading', { has: page.locator('.group-title', { hasText: /^P2$/ }) }).getByRole('button'),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  test('[TREE-06] sorted by title, a task dropped on the P2 heading takes P2 and keeps its parent', async ({
    app: page,
  }) => {
    await byPriority(page, { byTitle: true });
    const level = await row(page, 'Renew car insurance').getAttribute('aria-level');
    const box = (await row(page, 'Renew car insurance').locator('.title').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + box.height / 2 + 12, { steps: 3 });
    const heading = (await page
      .locator('.heading', { has: page.locator('.group-title', { hasText: /^P2$/ }) })
      .boundingBox())!;
    await page.mouse.move(heading.x + 60, heading.y + heading.height / 2, { steps: 8 });
    await expect(page.getByText('only its value changes')).toBeVisible();
    await page.mouse.up();
    await expect(page.getByText('Priority → P2')).toBeVisible();
    await expect.poll(() => headingOf(page, 'Renew car insurance')).toBe('P2');
    await expect(row(page, 'Renew car insurance')).toHaveAttribute('aria-level', level!);
  });

  test('[VIEW-18] [PROP-18] ADR 212 decision 17: Priority deleted, Today lists its tasks ungrouped with a notice; Group by… → None repairs it', async ({
    app: page,
  }) => {
    await todayByPriority(page);
    await expect(row(page, 'Renew car insurance')).toBeVisible();
    await openSettings(page);
    const { edit } = await propertySettings(page, /Priority/);
    await edit.getByRole('button', { name: 'Delete…' }).click();
    await edit.getByRole('button', { name: 'Delete Priority' }).click();
    await page.keyboard.press('Escape'); // back to the list
    await expect(screenTitle(page)).toHaveText('Today');
    const notice = page.getByRole('region', { name: 'About this view' });
    await expect(notice).toContainText('Grouped by priority, which was deleted: shown ungrouped.');
    await expect(row(page, 'Renew car insurance')).toBeVisible(); // the tasks, under no heading
    await expect(page.locator('.heading .group-title')).toHaveCount(0);

    await palette(page, 'Group by'); // the notice's button runs this command too
    await pickerOpen(page);
    await page.keyboard.type('None');
    await page.keyboard.press('Enter');
    await expect(notice).toHaveCount(0);
    await expect(page.locator('[data-view-id] .repair')).toHaveCount(0); // repaired
    await expect(row(page, 'Renew car insurance')).toBeVisible();
  });
});
