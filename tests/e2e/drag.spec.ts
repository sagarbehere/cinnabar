import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { framesPass } from './support/timing';
import { row } from './support/rows';
import { dropHint, screenTitle, sidebar } from './support/landmarks';

/** Presses on a row's title and moves past the drag threshold. */
async function pickUp(page: Page, title: string) {
  const box = (await row(page, title).locator('.title').boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + box.height / 2 + 12, { steps: 3 });
  return box;
}

test.describe('drag and drop', () => {
  test('[UI-18] re-nesting shows a placeholder, a ghost, a drop line and the new parent; the drop moves the task', async ({
    app: page,
  }) => {
    const start = await pickUp(page, 'Headless Node client on VPS');
    await expect(page.locator('.slot.placeholder')).toContainText('Headless Node client on VPS');
    await expect(page.locator('.ghost')).toContainText('Headless Node client on VPS');

    // Just below "Simulate storage pressure", one indent to the right: a sibling of it.
    const target = (await row(page, 'Simulate storage pressure').boundingBox())!;
    const indent = await page.evaluate(() =>
      parseFloat(getComputedStyle(document.querySelector('[role=tree]')!).getPropertyValue('--indent')),
    );
    await page.mouse.move(start.x + 20 + indent, target.y + target.height - 4, { steps: 8 });
    await expect(page.locator('.drop-line')).toBeVisible();
    await expect(row(page, 'iOS persistence test')).toContainText('new parent');
    await expect(dropHint(page).filter({ hasText: 'Nest under' })).toContainText('iOS persistence test');

    await page.mouse.up();
    await expect(page.locator('.ghost')).toBeHidden();
    const level = await row(page, 'Simulate storage pressure').getAttribute('aria-level');
    await expect(row(page, 'Headless Node client on VPS')).toHaveAttribute('aria-level', level!);
    await expect(page.getByText('Move', { exact: false }).last()).toBeVisible(); // the toast, with Undo

    await page.keyboard.press(`${mod}+z`);
    await expect(row(page, 'Headless Node client on VPS')).not.toHaveAttribute('aria-level', level!);
  });

  test('[UI-18] ADR 191: a drag held at the list’s bottom edge scrolls the list by itself, the pointer still; held back in the middle, it stops', async ({
    app: page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 360 }); // a list longer than its screen
    const scroller = page.locator('.scroller').filter({ has: page.getByRole('tree') });
    const scrolled = () => scroller.evaluate((el) => el.scrollTop);
    expect(await scrolled()).toBe(0);
    const first = (await page.getByRole('treeitem').first().locator('.title').textContent())!; // on the screen, at the list's top
    const start = await pickUp(page, first);
    await expect(page.locator('.ghost')).toBeVisible();
    const list = (await scroller.boundingBox())!;
    await page.mouse.move(start.x + 20, list.y + list.height - 2, { steps: 4 });
    await expect.poll(scrolled).toBeGreaterThan(40); // frames scrolled it, with no move of the mouse
    await page.mouse.move(start.x + 20, list.y + list.height / 2, { steps: 2 });
    const held = await scrolled();
    await framesPass(page); // none scrolls now
    expect(await scrolled()).toBe(held);
    await page.keyboard.press('Escape');
    await page.mouse.up();
  });

  test('[UI-18] a press the browser cancels (a touch scroll) starts no drag when the pointer moves later (R-205)', async ({
    app: page,
  }) => {
    const box = (await row(page, 'Headless Node client on VPS').locator('.title').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    // the browser cancels the press with its own pointer's id (R-351: another pointer's cancel ends nothing)
    await page.evaluate(() =>
      window.addEventListener(
        'pointerdown',
        (e) => ((window as unknown as { pressed: number }).pressed = e.pointerId),
        { once: true, capture: true },
      ),
    );
    await page.mouse.down();
    await page.evaluate(() =>
      window.dispatchEvent(
        new PointerEvent('pointercancel', {
          isPrimary: true,
          pointerId: (window as unknown as { pressed: number }).pressed,
        }),
      ),
    );
    await page.mouse.move(box.x + 30, box.y + box.height / 2 + 40, { steps: 3 });
    await expect(page.locator('.ghost')).toHaveCount(0);
    await page.mouse.up();
  });

  test('[UI-19] over the sidebar, drop targets show what changes and other views fade; Esc cancels', async ({
    app: page,
  }) => {
    await pickUp(page, 'Call electrician about the inverter');
    const views = sidebar(page);
    await expect(views.getByRole('button', { name: /^Logbook/ })).toHaveClass(/target/);
    // Anytime needs "no do date"; the inverter clears it, so it's a target. Its callout lists the change.
    const anytime = views.getByRole('button', { name: /^Anytime/ });
    const box = (await anytime.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + box.height / 2, { steps: 8 });
    await expect(anytime).toHaveClass(/over/);
    await expect(page.locator('.callout')).toContainText('Drop to apply');
    await expect(page.locator('.callout')).toContainText(/do/i);
    await expect(dropHint(page).filter({ hasText: 'faded views' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('.ghost')).toBeHidden();
    await page.mouse.up();
    await expect(screenTitle(page)).toHaveText('Today'); // nothing moved, no view switch
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
  });

  test('[UI-19] dropping on a view applies its rules', async ({ app: page }) => {
    await pickUp(page, 'Call electrician about the inverter');
    const someday = sidebar(page).getByRole('button', { name: /^Someday/ });
    const box = (await someday.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + box.height / 2, { steps: 8 });
    await expect(someday).toHaveClass(/over/);
    await page.mouse.up();
    await expect(row(page, 'Call electrician about the inverter')).toBeHidden(); // no longer in Today
    await expect(screenTitle(page)).toHaveText('Today');
  });

  test('[TREE-11] [DROP-01] dropping a task with open subtasks on the Logbook asks first; Complete all completes the branch (ADR 131)', async ({
    app: page,
  }) => {
    await pickUp(page, 'iOS persistence test');
    const logbook = sidebar(page).getByRole('button', { name: /^Logbook/ });
    const box = (await logbook.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText('iOS persistence test');
    await question.getByRole('button', { name: /Complete all/ }).click();
    for (const title of ['iOS persistence test', 'Force-quit and reopen', 'Simulate storage pressure'])
      await expect(row(page, title)).toBeHidden();
  });
});
