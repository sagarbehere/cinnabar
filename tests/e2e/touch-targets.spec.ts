import { expect, test } from './support/fixtures';
import { smallTargets } from './support/phone';

// [UI-32] The check each phone screen's test runs (ADR 174): what it must catch, and what it must let through.
test('@phone the touch-target check finds a control too small to press, and lets through one whose press area is widened', async ({ page }) => {
  await page.setContent(`
    <style>
      :root { --hit-min: 44px; }
      button { position: absolute; padding: 0; border: 0; }
      #small { left: 20px; top: 20px; width: 30px; height: 30px; }
      #big { left: 120px; top: 20px; width: 44px; height: 44px; }
      #widened { left: 220px; top: 32px; width: 20px; height: 20px; }
      #widened::before { content: ''; position: absolute; inset: -12px; }
      #hidden { display: none; }
    </style>
    <button id="small" aria-label="Small">s</button>
    <button id="big" aria-label="Big">b</button>
    <button id="widened" aria-label="Widened">w</button>
    <button id="hidden" aria-label="Hidden">h</button>
  `);
  expect(await smallTargets(page)).toEqual(['Small']);
});

test('@phone the check refuses a page without the tokens, rather than passing it', async ({ page }) => {
  await page.setContent('<button style="width: 10px; height: 10px">x</button>');
  await expect(smallTargets(page)).rejects.toThrow('--hit-min');
});
