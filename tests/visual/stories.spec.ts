import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { STRICT_COMPARISON, STRICT_STORIES_ENV } from '../../scripts/test-impact/strict-snapshots';
import { DESKTOP_ONLY, PHONE_MARKS, PHONE_ONLY_VARIANTS, PHONE_PROJECT, PHONE_VARIANTS } from './phone';

interface StoryIndex {
  stories: { id: string; title: string; variants: { id: string; title: string }[] }[];
}

// The story list is read when the tests are collected, from the last Histoire build.
// arch-exception(relative-path): the build its config's preview server serves, named as that config names it (`.histoire/dist`)
const index = JSON.parse(readFileSync('.histoire/dist/histoire.json', 'utf8')) as StoryIndex;
// ADR 103: the stories that render a component the change touches, compared strictly (the full run and `visual -- --update` name them).
const strict = new Set((process.env[STRICT_STORIES_ENV] ?? '').split(',').filter(Boolean));

// R-323: a desktop-only entry that names no story is stale, and would hide a new story of that name from the phone.
const stale = Object.keys(DESKTOP_ONLY).filter((title) => !index.stories.some((s) => s.title === title));
if (stale.length) throw new Error(`tests/visual/phone.ts' DESKTOP_ONLY names no story: ${stale.join(', ')}`);
for (const [name, list] of Object.entries({ PHONE_VARIANTS, PHONE_ONLY_VARIANTS })) {
  const staleVariants = Object.entries(list).filter(
    ([title, v]) => !index.stories.some((s) => s.title === title && s.variants.some((x) => v.only.test(x.title))),
  );
  if (staleVariants.length)
    throw new Error(
      `tests/visual/phone.ts' ${name} names no story or no variant of it: ${staleVariants.map(([t]) => t).join(', ')}`,
    );
}

for (const story of index.stories) {
  for (const variant of story.variants) {
    test(`${story.title} · ${variant.title}`, async ({ page }, info) => {
      const phone = info.project.name === PHONE_PROJECT;
      test.skip(phone && story.title in DESKTOP_ONLY, DESKTOP_ONLY[story.title] ?? '');
      const own = PHONE_VARIANTS[story.title];
      test.skip(phone && own !== undefined && !own.only.test(variant.title), own?.why ?? '');
      const phoneOnly = PHONE_ONLY_VARIANTS[story.title];
      test.skip(!phone && phoneOnly !== undefined && phoneOnly.only.test(variant.title), phoneOnly?.why ?? '');
      // B-97: marked once the page is parsed, before its module scripts mount the story: at the script's start the parser
      // had not made the <html> it keeps, and the mark set there was lost (every phone baseline was the desktop's arrangement).
      if (phone)
        await page.addInitScript(
          (marks) =>
            document.addEventListener(
              'readystatechange',
              () => {
                for (const [k, v] of Object.entries(marks)) document.documentElement.setAttribute(k, v);
              },
              { once: true },
            ),
          PHONE_MARKS,
        );
      // The story's module is imported when the sandbox starts: wait for it to load and mount, so an
      // update never records a page before its story is drawn.
      await page.goto(`/__sandbox.html?storyId=${story.id}&variantId=${variant.id}`, { waitUntil: 'networkidle' });
      await page.locator('#app > *').first().waitFor({ state: 'attached' }); // mounted (a story may have no text)
      await page.evaluate(() => document.fonts.ready);
      if (phone)
        for (const [k, v] of Object.entries(PHONE_MARKS))
          await expect(page.locator('html'), "the page in the phone's arrangement").toHaveAttribute(k, v);
      // One restyle of the page before the picture, so it shows the settled layout whatever order the
      // stylesheets loaded in: Chromium leaves a native select's text 1px off until the next restyle
      // when the styles are in place at its first layout (measured when R-32 removed Tailwind).
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--settled', '1');
        void getComputedStyle(document.documentElement).getPropertyValue('--settled');
        document.documentElement.style.removeProperty('--settled');
      });
      // No fixed wait (R-42): toHaveScreenshot takes screenshots until two in a row are the same.
      await expect(page).toHaveScreenshot(phone ? `${variant.id}-phone.png` : `${variant.id}.png`, {
        fullPage: true,
        ...(strict.has(story.id) ? STRICT_COMPARISON : {}),
      });
    });
  }
}
