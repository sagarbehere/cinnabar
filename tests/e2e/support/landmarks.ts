// The app's landmarks as a person finds them, by role and name (R-106): the specs ask these, never a
// role written out again or a CSS class (signature `e2e-landmark`).
import type { Locator, Page } from '@playwright/test';

/** Where to look: the page, or a part of it (a screen's title inside Help). */
type Scope = Page | Locator;

/** [UI-01] The sidebar: the views, the Trash and Help. */
export const sidebar = (page: Scope) => page.getByRole('complementary', { name: 'Views' });

/** [UI-72] The toast. */
export const toast = (page: Scope) => page.getByRole('status', { name: 'Notifications' });
/** [UI-102] A picker's line saying what the text typed would do. */
export const pickerSays = (page: Scope) => page.getByRole('status', { name: 'What it reads as' });

/** The working dialog's accessible name, for a page script that watches for it (R-252). */
export const WORKING_DIALOG = 'Working';
/** [EXP-10] What a long command says it is doing (an import), in a dialog of its own. */
export const workingDialog = (page: Scope) => page.getByRole('status', { name: WORKING_DIALOG });

/** [UI-19] While dragging, what a drop would do. */
export const dropHint = (page: Scope) => page.getByRole('status', { name: 'Drop hint' });

/** [DROP-08] The view editor's check of its drop rules. */
export const ruleCheck = (scope: Scope) => scope.getByRole('status', { name: 'Rule check' });

/** [UI-92] A slow job's words, above the toast. */
export const busyNotice = (page: Scope) => page.getByRole('status', { name: 'Progress' });

/** The open screen's title: the view's name, Settings, Help, the Trash. */
export const screenTitle = (page: Scope) => page.getByRole('heading', { level: 1 });

/** [UI-24] ADR 193: a view's "‹" on the phone, back to the views screen: named by its command, *Show views*. */
export const viewsBack = (page: Scope) => page.getByRole('button', { name: 'Show views', exact: true });

/**
 * The open screen's title found by its tag: while a menu is open the rest of the page is hidden from
 * assistive tech, so `screenTitle` can't find it (the sidebar's right-click menu, [UI-57]).
 */
export const screenTitleUnderMenu = (page: Scope) => page.locator('h1');

/** [UI-04] The line under the view's title: its date and how many tasks it shows. */
export const viewSubtitle = (page: Scope) => page.locator('header.header .subtitle');

/** Settings, in the list's place ([CMD-51]). */
export const settings = (page: Scope) => page.getByRole('region', { name: 'Settings' });
/**
 * Settings → Properties, with Settings open: its list of properties and the selected one's editor. With `property`,
 * the property whose button matches it is selected first, by a click.
 */
export async function propertySettings(page: Page, property?: RegExp) {
  const screen = settings(page);
  await screen.getByRole('button', { name: 'Properties' }).click();
  const list = screen.getByRole('navigation', { name: 'Properties' });
  if (property) await list.getByRole('button', { name: property }).click();
  return { screen, list, edit: screen.getByRole('region', { name: 'Edit property' }) };
}

/** Help, in the list's place ([UI-60]). */
export const help = (page: Scope) => page.getByRole('region', { name: 'Help', exact: true });

/** [UI-60] The Help page shown on the desktop: its tab marked current (the screen's title is always "Help"). */
export const shownHelpPage = (scope: Scope) =>
  scope.getByRole('navigation', { name: 'Help pages' }).locator('[aria-current="page"]');

/** [UI-63] The Trash, in the list's place. */
export const trash = (page: Scope) => page.getByRole('region', { name: 'Trash' });

/** [UI-20] The view editor, on a view (`edit`) or a new one. */
export const viewEditor = (page: Scope, mode: 'edit' | 'new' = 'edit') =>
  page.getByRole('form', { name: mode === 'edit' ? 'Edit view' : 'New view' });

/** [UI-04] ADR 188: the view's "⋯" in the header (the phone's at the top right), and its menu. */
export const viewActions = (page: Page) => page.getByRole('button', { name: 'View actions' });
/** [UI-04] Opens the view editor as a click does: the header's "⋯", then *Edit view…* (ADR 188: was *View options*). */
export async function editViewByMenu(page: Page): Promise<void> {
  await viewActions(page).click();
  await page
    .getByRole('menu', { name: 'View actions' })
    .getByRole('menuitem', { name: /^Edit view…/ })
    .click();
}

/** A colour token's value (`red`), as the browser computes a colour: to compare with an element's own. */
export const tokenColour = (page: Page, token: string): Promise<string> =>
  page.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = `var(--${name})`;
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, token);
