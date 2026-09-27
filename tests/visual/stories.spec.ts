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
      await page.goto(`/__sandbox.html?storyId=${story.id}&variantId=${variant.id}`);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(150);
      await expect(page).toHaveScreenshot(`${variant.id}.png`, { fullPage: true });
    });
  }
}
