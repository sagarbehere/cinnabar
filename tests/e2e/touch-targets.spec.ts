import { expect, test } from './support/fixtures';
import { pastTheSides, smallFieldText, smallTargets } from './support/phone';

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
  <label class="at" for="under" style="left: 20px; top: 400px; height: 15px">Relay</label>
  <input class="at" id="under" aria-label="a field under its label" style="left: 20px; top: 421px; width: 200px; height: 30px">
  <label class="at" for="tall" style="left: 240px; top: 400px; height: 15px">Phrase</label>
  <input class="at" id="tall" aria-label="a 44px field under its label" style="left: 240px; top: 421px; width: 120px; height: 44px">
  <style>#static::before { content: ''; position: absolute; inset: -20px; } #through::before { content: ''; position: absolute; inset: -12px; pointer-events: none; }</style>
  <div style="position: absolute; left: 20px; top: 480px; width: 300px; height: 60px">
    <button id="static" aria-label="a pseudo-element on a static control" style="width: 20px; height: 20px; padding: 0; border: 0">p</button>
  </div>
  <button class="at" id="through" aria-label="a pseudo-element a finger can't hit" style="left: 200px; top: 500px; width: 20px; height: 20px">t</button>
  <button class="at" aria-label="43.6px" style="left: 260px; top: 480px; width: 44px; height: 43.6px">f</button>
  <style>#bordered::before { content: ''; position: absolute; inset: -12px; }</style>
  <button class="at" id="bordered" aria-label="widened from inside its border" style="left: 20px; top: 600px; width: 20px; height: 20px; border: 2px solid">b</button>
  <button class="at" aria-label="0.4px past the screen's bottom" style="left: 320px; top: calc(100vh - 43.6px); width: 44px; height: 44px">p</button>
  <button class="at" aria-label="43.2px, 0.4px past the screen's right" style="left: calc(100vw - 43.6px); top: 560px; width: 44px; height: 43.2px">q</button>
`;

test('@phone the touch-target check finds what is too small to press, a pixel short included', async ({ page }) => {
  await page.setContent(PAGE);
  expect((await smallTargets(page)).small).toEqual([
    '30px',
    '43px',
    'a short link',
    'a bare radio',
    'button',
    'a field under its label',
    'a pseudo-element on a static control',
    "a pseudo-element a finger can't hit",
    '43.6px',
    'widened from inside its border',
    "43.2px, 0.4px past the screen's right",
  ]);
});

test('@phone it lets through a press area widened by a pseudo-element or a label, a row, the screen’s edge, and what a finger can’t reach now', async ({
  page,
}) => {
  await page.setContent(PAGE);
  const { small, unjudged } = await smallTargets(page);
  for (const fine of [
    '44px',
    'widened both ways',
    'widened to one side',
    'a radio in its label',
    'a row',
    "flush at the screen's edge",
    'a 44px field under its label',
    "0.4px past the screen's bottom",
    'scrolled out of reach',
    'covered',
    'hidden',
    'not drawn',
  ]) {
    expect(small, fine).not.toContain(fine);
  }
  expect(unjudged).toEqual(['scrolled out of reach', 'covered', 'hidden']); // a screen's test asserts none (ADR 174)
});

test('@phone the check refuses a page without the tokens, rather than passing it', async ({ page }) => {
  await page.setContent('<button style="width: 10px; height: 10px">x</button>');
  await expect(smallTargets(page)).rejects.toThrow('--hit-min');
});

test('@phone the field-text check finds a field under 16px, and lets through one at 16px and a checkbox', async ({
  page,
}) => {
  await page.setContent(`
    <input aria-label="small text" style="font-size: 14px">
    <textarea aria-label="16px text" style="font-size: 16px"></textarea>
    <input type="checkbox" aria-label="a checkbox" style="font-size: 10px">
    <div contenteditable="true" aria-label="small editable" style="font-size: 12px">x</div>
  `);
  expect(await smallFieldText(page)).toEqual(['small text', 'small editable']);
});

test('@phone `within` judges only what is inside it: a sheet’s controls, not the screen under its backdrop', async ({
  page,
}) => {
  await page.setContent(
    '<style>:root { --hit-min: 44px; }</style><button style="width: 10px; height: 10px">under</button><div id="sheet"><button style="width: 44px; height: 44px">in</button></div>',
  );
  expect((await smallTargets(page)).small).toEqual(['under']);
  expect(await smallTargets(page, { within: '#sheet' })).toEqual({ small: [], unjudged: [] });
});

test('@phone `scroll` brings each control into view before judging it: one scrolled out of its scroller is judged', async ({
  page,
}) => {
  await page.setContent(PAGE);
  const { small, unjudged } = await smallTargets(page, { scroll: true });
  expect(small).toContain('scrolled out of reach');
  expect(unjudged).toEqual(['covered', 'hidden']);
});

test('@phone `within` that matches nothing fails, rather than judging nothing and passing (review F1 of d5c7551)', async ({
  page,
}) => {
  await page.setContent(
    '<style>:root { --hit-min: 44px; }</style><aside aria-label="Views"><button style="width: 44px; height: 44px">in</button></aside>',
  );
  await expect(smallTargets(page, { within: '[role=complementary]' })).rejects.toThrow('nothing matches');
  await expect(pastTheSides(page, '[role=complementary]')).rejects.toThrow('nothing matches');
  expect(await smallTargets(page, { within: 'aside' })).toEqual({ small: [], unjudged: [] });
});

test('@phone [UI-87] the off-screen check finds a control past either side, and lets through one inside, one flush at an edge, one off the bottom and one not drawn', async ({
  page,
}) => {
  await page.setContent(`
    <style>body { margin: 0; } .at { position: absolute; padding: 0; border: 0; margin: 0; width: 44px; height: 44px; }</style>
    <div id="screen">
      <button class="at" aria-label="past the right" style="left: calc(100vw - 20px); top: 0">r</button>
      <button class="at" aria-label="past the left" style="left: -20px; top: 60px">l</button>
      <button class="at" aria-label="inside" style="left: 100px; top: 0">i</button>
      <button class="at" aria-label="flush right" style="left: calc(100vw - 44px); top: 120px">f</button>
      <button class="at" aria-label="below the screen" style="left: 100px; top: calc(100vh + 200px)">b</button>
      <button aria-label="not drawn" style="display: none">n</button>
    </div>
  `);
  expect(await pastTheSides(page, '#screen')).toEqual(['past the right', 'past the left']);
});
