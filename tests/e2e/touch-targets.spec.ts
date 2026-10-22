import { expect, test } from './support/fixtures';
import { smallFieldText, smallTargets } from './support/phone';

// [UI-32] The checks each phone screen's test runs (ADR 174), on a page of their own: what they must catch, and what
// they must let through, in the forms the app uses (buttons, links, checkboxes, a radio in its label, rows, fields).
const PAGE = `
  <style>
    :root { --hit-min: 44px; }
    body { margin: 0; }
    .at { position: absolute; padding: 0; border: 0; margin: 0; font-size: 16px; }
  </style>
  <button class="at" aria-label="30px" style="left: 20px; top: 20px; width: 30px; height: 30px">s</button>
  <button class="at" aria-label="43px" style="left: 80px; top: 20px; width: 43px; height: 43px">s</button>
  <a class="at" href="#" style="left: 140px; top: 20px; width: 60px; height: 20px">a short link</a>
  <input class="at" type="radio" id="bare" aria-label="a bare radio" style="left: 220px; top: 20px; width: 13px; height: 13px">

  <button class="at" aria-label="44px" style="left: 20px; top: 100px; width: 44px; height: 44px">b</button>
  <style>#both::before { content: ''; position: absolute; inset: -12px; } #left::before { content: ''; position: absolute; left: -24px; top: -12px; right: 0; bottom: -12px; }</style>
  <button class="at" id="both" aria-label="widened both ways" style="left: 100px; top: 112px; width: 20px; height: 20px">w</button>
  <button class="at" id="left" aria-label="widened to one side" style="left: 180px; top: 112px; width: 20px; height: 20px">w</button>
  <label class="at" style="left: 240px; top: 100px; width: 120px; height: 44px; display: flex; align-items: center"><input type="radio" aria-label="a radio in its label" style="width: 13px; height: 13px; margin: 0"> In its label</label>
  <div class="at" role="treeitem" aria-label="a row" tabindex="0" style="left: 0; top: 160px; width: 300px; height: 46px">row</div>
  <button class="at" aria-label="flush at the screen's edge" style="left: 0; top: 220px; width: 44px; height: 44px">e</button>

  <div class="at" style="left: 20px; top: 280px; width: 200px; height: 60px; overflow: auto"><div style="height: 400px"></div><button aria-label="scrolled out of reach" style="width: 10px; height: 10px">x</button></div>
  <button class="at" aria-label="covered" style="left: 260px; top: 280px; width: 10px; height: 10px">c</button>
  <div class="at" style="left: 250px; top: 270px; width: 40px; height: 40px; background: #fff"></div>
  <button class="at" aria-label="hidden" style="left: 20px; top: 360px; width: 10px; height: 10px; visibility: hidden">h</button>
  <button aria-label="not drawn" style="display: none">n</button>
  <button class="at" style="left: 320px; top: 20px; width: 10px; height: 10px"></button>
`;

test('@phone the touch-target check finds what is too small to press, a pixel short included', async ({ page }) => {
  await page.setContent(PAGE);
  expect(await smallTargets(page)).toEqual(['30px', '43px', 'a short link', 'a bare radio', 'button']);
});

test('@phone it lets through a press area widened by a pseudo-element or a label, a row, the screen’s edge, and what a finger can’t reach now', async ({ page }) => {
  await page.setContent(PAGE);
  const small = await smallTargets(page);
  for (const fine of ['44px', 'widened both ways', 'widened to one side', 'a radio in its label', 'a row', "flush at the screen's edge", 'scrolled out of reach', 'covered', 'hidden', 'not drawn']) {
    expect(small, fine).not.toContain(fine);
  }
});

test('@phone the check refuses a page without the tokens, rather than passing it', async ({ page }) => {
  await page.setContent('<button style="width: 10px; height: 10px">x</button>');
  await expect(smallTargets(page)).rejects.toThrow('--hit-min');
});

test('@phone the field-text check finds a field under 16px, and lets through one at 16px and a checkbox', async ({ page }) => {
  await page.setContent(`
    <input aria-label="small text" style="font-size: 14px">
    <textarea aria-label="16px text" style="font-size: 16px"></textarea>
    <input type="checkbox" aria-label="a checkbox" style="font-size: 10px">
    <div contenteditable="true" aria-label="small editable" style="font-size: 12px">x</div>
  `);
  expect(await smallFieldText(page)).toEqual(['small text', 'small editable']);
});
