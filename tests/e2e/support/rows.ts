// The list's rows and the task pane, as a test finds them.
import { expect, type Page } from '@playwright/test';
import { withHooks } from './hooks';
import { queueIdle } from './queue';

/**
 * Moves the keyboard cursor down until it's on a task. Keys run at their turn on the app's queue (ADR 055), so each press
 * is waited for before the cursor is read; reading sooner sees it short of the task while the presses already sent carry it past.
 */
export async function arrowTo(page: Page, title: string): Promise<void> {
  for (let i = 0; i < 60 && (await activeTitle(page)) !== title; i++) {
    await page.keyboard.press('ArrowDown');
    await queueIdle(page);
  }
  await expect.poll(() => activeTitle(page)).toBe(title);
}

export const row = (page: Page, title: string) => page.getByRole('treeitem').filter({ hasText: title }).first();

/** The title of the active (keyboard-focused) row. */
export const activeTitle = (page: Page) =>
  page.evaluate(() => {
    const id = document.querySelector('[role=tree]')?.getAttribute('aria-activedescendant');
    return id ? document.getElementById(id)?.querySelector('.title, .title-input')?.textContent?.trim() : null;
  });

/** The task details pane, whichever landmark role it has (Q12 makes it one). */
export const taskPane = (page: Page) => page.getByRole('complementary', { name: 'Task details' }); // one pane landmark (Q12, ADR 068 decision 5)

/**
 * How many rows the list of the view named `view` holds (drawn or not), through the app's dev-only handle: 0 while
 * another view is open, so a count is never the last view's in the moment before a key opens this one (the list after
 * an import holds 1,082 rows of the 2,000-task seed, Anytime 979: a poll for 900 passed on it, and R-331's test chose a
 * task Anytime doesn't hold). Once `view` is open, its rows are none until they are read ([UI-95]).
 */
export const listRowCount = (page: Page, view: string): Promise<number> =>
  withHooks(
    page,
    (h, name) => (h.__cinnabar.testing.view.value?.name === name ? h.__cinnabar.listRows.value.length : 0),
    view,
  );

/** R-331: the title of the task `fraction` of the way down the task rows (drawn or not) of the view named `view`, as the palette lists it; '' while another view is open. */
export const taskTitleAt = (page: Page, view: string, fraction: number): Promise<string> =>
  withHooks(
    page,
    (h, [name, f]) => {
      if (h.__cinnabar.testing.view.value?.name !== name) return '';
      const tasks = h.__cinnabar.listRows.value.flatMap((r) => (r.kind === 'task' ? [r.id] : []));
      return h.__cinnabar.schema.value?.filter.tasks?.titleOf(tasks[Math.floor(tasks.length * f)] ?? '') ?? '';
    },
    [view, fraction] as const,
  );

/** [VIEW-18] The heading a task's row is drawn under: the nearest group heading above it in the list ('not drawn' without the row). */
export const headingOf = (page: Page, title: string): Promise<string | null> =>
  page.locator('.heading .group-title, [role=treeitem] .title').evaluateAll((els, t) => {
    let heading: string | null = null;
    for (const el of els) {
      if (el.classList.contains('group-title')) heading = el.textContent?.trim() ?? null;
      else if (el.textContent?.trim() === t) return heading;
    }
    return 'not drawn';
  }, title);
