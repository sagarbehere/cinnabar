// ADR 174: the phone project runs only the tests whose title carries `@phone`; the desktop projects skip them.
import { expect, type Page } from '@playwright/test';

export const PHONE_TITLE = /@phone\b/;

/** [UI-85] The selection mode's bar's name, for a CSS selector that must name it (`smallTargets`' `within`). */
export const SELECTION_BAR_LABEL = 'Selected tasks';
/** [UI-85] The selection mode's bar: its count and Done. */
export const selectionBar = (page: Page) => page.getByRole('group', { name: SELECTION_BAR_LABEL });

/**
 * [UI-85] D80: *Select* from the view's ⋯, by touch, and its bar shown: the mode comes once the list is painted with nothing
 * marked ([UI-87] P2, `startSelecting`), so a tap before the bar shows is a tap outside the mode, as a person sees it.
 */
export async function startSelecting(page: Page) {
  await page.getByRole('button', { name: 'View actions' }).tap();
  await page
    .getByRole('menu', { name: 'View actions' })
    .getByRole('menuitem', { name: /^Select$/ })
    .tap();
  await expect(selectionBar(page)).toBeVisible();
}

/** [UI-32] The ARIA roles a finger presses (the widget roles); `tests/integration/touch-target-roles.test.ts` checks every role the components use is here or in `CONTAINER_ROLES`. */
export const PRESSED_ROLES = [
  'button',
  'checkbox',
  'combobox',
  'link',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'textbox',
  'treeitem',
];
/** Roles that hold controls or say something, never pressed themselves. */
export const CONTAINER_ROLES = [
  'alert',
  'dialog',
  'form',
  'group',
  'img',
  'list',
  'listbox',
  'listitem',
  'menu',
  'note',
  'presentation',
  'radiogroup',
  'region',
  'search',
  'status',
  'tablist',
  'tree',
];
const PRESSED = [
  'button',
  'a[href]',
  'input:not([type=hidden])',
  'select',
  'textarea',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
  ...PRESSED_ROLES.map((r) => `[role=${r}]`),
].join(', ');

/**
 * [UI-32] The controls on screen whose press area is narrower or shorter than `--hit-min` (`small`), each named by its
 * label, its text, or its tag and id; and those it couldn't judge (`unjudged`), so a screen's test can say it judged
 * them all. The press area is the control's box joined with the `<label>` it is in (a `label for` elsewhere is a press
 * of its own) and, on a positioned control, an absolutely positioned `::before` or `::after` a finger can hit, on one
 * side or both, clipped to the screen: measured from the layout, since
 * WebKit's touch hit-testing is a few pixels generous (a 43px button hit across 46px). A control whose centre a finger
 * can't press now (covered by an overlay, scrolled out of its scroller or off the screen, hidden) isn't judged: the
 * screen's test brings it into reach first, or asks for `scroll`: each control's press area scrolled into view in its
 * scrollers before it is judged (a sheet's list, the sheet itself). `within` (a selector) judges only the controls inside what it
 * matches: a sheet's, the screen under its backdrop left out.
 */
export function smallTargets(
  page: Page,
  { within = ':root', scroll = false } = {},
): Promise<{ small: string[]; unjudged: string[] }> {
  return page.evaluate(
    ([selector, scope, reach]) => {
      const min = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hit-min'));
      if (!(min > 0)) throw new Error('--hit-min isn’t defined: the tokens aren’t loaded');
      const nameOf = (el: HTMLElement) =>
        el.getAttribute('aria-label') ||
        el.textContent?.trim().slice(0, 40) ||
        `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}`;
      type Box = { l: number; t: number; r: number; b: number };
      const boxOf = (r: DOMRect): Box => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
      const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : null);
      /**
       * A positioned pseudo-element's box, from its offsets against the control's padding box (`inset`, or an offset and a
       * size): inside its border, where the browser places it (review F2 of 1a8a62f).
       */
      const pseudo = (el: HTMLElement, which: '::before' | '::after', outer: Box): Box | null => {
        const cs = getComputedStyle(el, which);
        const own = getComputedStyle(el);
        if (
          cs.content === 'none' ||
          cs.position !== 'absolute' ||
          cs.pointerEvents === 'none' ||
          own.position === 'static'
        )
          return null; // offsets from the control's box only when it is positioned
        const border = (side: string) => parseFloat(own.getPropertyValue(`border-${side}-width`)) || 0;
        const box = {
          l: outer.l + border('left'),
          t: outer.t + border('top'),
          r: outer.r - border('right'),
          b: outer.b - border('bottom'),
        };
        const [l, t, r, b, w, h] = [px(cs.left), px(cs.top), px(cs.right), px(cs.bottom), px(cs.width), px(cs.height)];
        const left = l !== null ? box.l + l : r !== null && w !== null ? box.r - r - w : null;
        const right = r !== null ? box.r - r : left !== null && w !== null ? left + w : null;
        const top = t !== null ? box.t + t : b !== null && h !== null ? box.b - b - h : null;
        const bottom = b !== null ? box.b - b : top !== null && h !== null ? top + h : null;
        return left === null || right === null || top === null || bottom === null
          ? null
          : { l: left, t: top, r: right, b: bottom };
      };
      const join = (a: Box, z: Box | null): Box =>
        z ? { l: Math.min(a.l, z.l), t: Math.min(a.t, z.t), r: Math.max(a.r, z.r), b: Math.max(a.b, z.b) } : a;
      const small: string[] = [];
      const unjudged: string[] = [];
      const roots = [...document.querySelectorAll(scope)];
      if (roots.length === 0) throw new Error(`nothing matches ${scope}: no control would be judged`); // a selector that misses passes every test
      for (const el of roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>(selector)])) {
        const owner = el.closest('label');
        if (reach) (owner ?? el).scrollIntoView({ block: 'nearest', inline: 'nearest' }); // the whole press area, a small checkbox's label with it
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue; // not drawn: no control on screen
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        if (hit === null || !(el.contains(hit) || owner?.contains(hit))) {
          unjudged.push(nameOf(el)); // not pressable now
          continue;
        }
        const own = boxOf(rect);
        let area = join(join(own, pseudo(el, '::before', own)), pseudo(el, '::after', own));
        if (owner) area = join(area, boxOf(owner.getBoundingClientRect()));
        const wide = Math.min(area.r, innerWidth) - Math.max(area.l, 0);
        const tall = Math.min(area.b, innerHeight) - Math.max(area.t, 0);
        // a scroller's fractional position leaves a control in reach a fraction of a pixel past the screen's edge: half a pixel there;
        // elsewhere one layout unit, a 64th of a pixel, as WebKit places a box (a press area centred on a 1.33px border, review of 1a8a62f)
        const slack = area.l < 0 || area.t < 0 || area.r > innerWidth || area.b > innerHeight ? 0.5 : 1 / 64;
        if (wide < min - slack || tall < min - slack) small.push(nameOf(el));
      }
      return { small, unjudged };
    },
    [PRESSED, within, scroll] as const,
  );
}

/**
 * [UI-87] The controls inside `within` that reach past the screen's sides, each named as `smallTargets` names it: a
 * column too narrow for what it holds pushes them out, where a finger can't reach them (the view editor's filter beside
 * its side column on the phone, L3 of the iPhone check). Measured where they are drawn, without scrolling.
 */
export function pastTheSides(page: Page, within: string): Promise<string[]> {
  return page.evaluate(
    ([selector, scope]) => {
      const roots = [...document.querySelectorAll(scope)];
      if (roots.length === 0) throw new Error(`nothing matches ${scope}: no control would be judged`);
      return roots
        .flatMap((root) => [...root.querySelectorAll<HTMLElement>(selector)])
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.left < -0.5 || r.right > innerWidth + 0.5);
        })
        .map((el) => el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 40) || el.tagName.toLowerCase());
    },
    [PRESSED, within] as const,
  );
}

/** [UI-32] The text fields on screen whose text is under 16px, below which iOS zooms in when the field takes the focus. */
export function smallFieldText(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable=""], [contenteditable=true]',
      ),
    ]
      .filter((el) => el.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(el).fontSize) < 16)
      .map(
        (el) =>
          el.getAttribute('aria-label') ||
          el.getAttribute('placeholder') ||
          `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}`,
      ),
  );
}
