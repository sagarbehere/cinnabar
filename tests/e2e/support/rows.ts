// The list's rows and the task pane, as a test finds them.
import type { Page } from '@playwright/test';

export const row = (page: Page, title: string) => page.getByRole('treeitem').filter({ hasText: title }).first();

/** The title of the active (keyboard-focused) row. */
export const activeTitle = (page: Page) =>
  page.evaluate(() => {
    const id = document.querySelector('[role=tree]')?.getAttribute('aria-activedescendant');
    return id ? document.getElementById(id)?.querySelector('.title, .title-input')?.textContent?.trim() : null;
  });

/** The task details pane, whichever landmark role it has (Q12 makes it one). */
export const taskPane = (page: Page) => page.getByRole('complementary', { name: 'Task details' }); // one pane landmark (Q12, ADR 068 decision 5)

/** How many rows the list holds (drawn or not): the app's own count, through its dev-only handle. */
export const listRowCount = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __cinnabar: { listRows: { value: unknown[] } } }).__cinnabar.listRows.value.length);
