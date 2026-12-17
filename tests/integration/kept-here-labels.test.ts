import { describe, expect, it } from 'vitest';
import { readSources, REPO_ROOT } from '../../scripts/lib/paths';
import { codeOf } from '../../scripts/lib/comments';
import { SETTINGS_KEPT_HERE } from '../../packages/core/src/local-state';

// [UI-120] ADR 255 decision 6: every row of a setting kept on this device carries the "This device" pill, and no other
// row does. The pill on a row is drawn only by `KeptHereLabel`, whose label is typed to core's list; this holds the
// other half, every row the list names drawn once, on every platform's Settings (a browser's end-to-end test reaches
// only some of them).

/** The labels each component draws with the pill, and the pills drawn otherwise (not the section's sentence). */
function pills(text: string): { labels: string[]; bare: number } {
  const labels = [...text.matchAll(/<KeptHereLabel\s+label="([^"]*)"/g)].map((m) => m[1] as string);
  return { labels, bare: [...text.matchAll(/<ThisDevice\s*\/>/g)].length };
}

describe('the "This device" pill on Settings’ rows', () => {
  it('[UI-120] the check reads a row’s label and tells a bare pill from the sentence', () => {
    expect(pills('<KeptHereLabel label="Theme" />\n<ThisDevice sentence />\n<span>X <ThisDevice /></span>')).toEqual({
      labels: ['Theme'],
      bare: 1,
    });
  });

  it('[UI-120] every row core’s list names is drawn with the pill exactly once, and a pill on no other row', () => {
    const files = readSources(REPO_ROOT, ['packages/ui/src/components/**/*.vue']).map((f) => ({
      path: f.path,
      found: pills(codeOf(f.path, f.content)),
    }));
    const drawn = files.flatMap((f) => f.found.labels).sort();
    expect(drawn).toEqual([...SETTINGS_KEPT_HERE.values()].flat().sort());
    const bare = files.filter((f) => f.found.bare > 0).map((f) => f.path);
    expect(bare).toEqual(['packages/ui/src/components/KeptHereLabel.vue']);
  });
});
