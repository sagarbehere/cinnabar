import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

interface StoryIndex {
  stories: { id: string; title: string; variants: { id: string; title: string }[] }[];
}

// The story list is read when the tests are collected, from the last Histoire build.
const index = JSON.parse(readFileSync('.histoire/dist/histoire.json', 'utf8')) as StoryIndex;

for (const story of index.stories) {
  for (const variant of story.variants) {
    test(`${story.title} · ${variant.title}`, async ({ page }) => {
      // The story's module is imported when the sandbox starts: wait for it to load and mount, so an
      // update never records a page before its story is drawn.
      await page.goto(`/__sandbox.html?storyId=${story.id}&variantId=${variant.id}`, { waitUntil: 'networkidle' });
      await page.locator('#app > *').first().waitFor({ state: 'attached' }); // mounted (a story may have no text)
      await page.evaluate(() => document.fonts.ready);
      // No fixed wait (R-42): toHaveScreenshot takes screenshots until two in a row are the same.
      await expect(page).toHaveScreenshot(`${variant.id}.png`, { fullPage: true });
    });
  }
}
