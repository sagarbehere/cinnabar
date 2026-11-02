import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { STRICT_COMPARISON, STRICT_STORIES_ENV } from '../../scripts/test-impact/strict-snapshots';
import { DESKTOP_ONLY, PHONE_MARKS, PHONE_PROJECT } from './phone';

interface StoryIndex {
  stories: { id: string; title: string; variants: { id: string; title: string }[] }[];
}

// The story list is read when the tests are collected, from the last Histoire build.
// arch-exception(relative-path): the build its config's preview server serves, named as that config names it (`.histoire/dist`)
const index = JSON.parse(readFileSync('.histoire/dist/histoire.json', 'utf8')) as StoryIndex;
// ADR 103: the stories that render a component the change touches, compared strictly (verify:fast names them).
const strict = new Set((process.env[STRICT_STORIES_ENV] ?? '').split(',').filter(Boolean));

// R-323: a desktop-only entry that names no story is stale, and would hide a new story of that name from the phone.
const stale = Object.keys(DESKTOP_ONLY).filter((title) => !index.stories.some((s) => s.title === title));
if (stale.length) throw new Error(`tests/visual/phone.ts' DESKTOP_ONLY names no story: ${stale.join(', ')}`);

for (const story of index.stories) {
  for (const variant of story.variants) {
    test(`${story.title} · ${variant.title}`, async ({ page }, info) => {
      const phone = info.project.name === PHONE_PROJECT;
      test.skip(phone && story.title in DESKTOP_ONLY, DESKTOP_ONLY[story.title] ?? '');
      if (phone) await page.addInitScript((marks) => { for (const [k, v] of Object.entries(marks)) document.documentElement.setAttribute(k, v); }, PHONE_MARKS);
      // The story's module is imported when the sandbox starts: wait for it to load and mount, so an
      // update never records a page before its story is drawn.
      await page.goto(`/__sandbox.html?storyId=${story.id}&variantId=${variant.id}`, { waitUntil: 'networkidle' });
      await page.locator('#app > *').first().waitFor({ state: 'attached' }); // mounted (a story may have no text)
      await page.evaluate(() => document.fonts.ready);
      // One restyle of the page before the picture, so it shows the settled layout whatever order the
      // stylesheets loaded in: Chromium leaves a native select's text 1px off until the next restyle
      // when the styles are in place at its first layout (measured when R-32 removed Tailwind).
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--settled', '1');
        void getComputedStyle(document.documentElement).getPropertyValue('--settled');
        document.documentElement.style.removeProperty('--settled');
      });
      // No fixed wait (R-42): toHaveScreenshot takes screenshots until two in a row are the same.
      await expect(page).toHaveScreenshot(phone ? `${variant.id}-phone.png` : `${variant.id}.png`, { fullPage: true, ...(strict.has(story.id) ? STRICT_COMPARISON : {}) });
    });
  }
}
