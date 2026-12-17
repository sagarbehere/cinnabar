import { describe, expect, it } from 'vitest';
import { readSources, REPO_ROOT } from '../../scripts/lib/paths';
import { codeOf } from '../../scripts/lib/comments';
import { SETTINGS_KEPT_HERE } from '../../packages/core/src/local-state';

// [UI-120] ADR 255 decision 6: every row of a setting kept on this device carries the "This device" pill, and its control
// says so to a screen reader (`THIS_DEVICE_DESCRIPTION`); no other row does. The pill on a row is drawn only by
// `KeptHereLabel`, whose label is typed to core's list; this holds the rest, every row the list names drawn once with its
// control described, on every platform's Settings (a browser's end-to-end test reaches only some of them).

/** Rows that show a value and have no control to describe: the relay's address, shown as text. */
const NO_CONTROL = new Set(['Relay']);

/** A tag's attributes: a component's own name or its kebab-case, up to the tag's end. */
const tags = (text: string, name: string, kebab: string) =>
  [...text.matchAll(new RegExp(`<(?:${name}|${kebab})\\b([^>]*)>`, 'g'))].map((m) => ({
    attrs: m[1] as string,
    at: m.index,
    end: m.index + m[0].length,
  }));

/** Each pill a component draws: its row's label and whether the row's control is described; and the bare pills (not the sentence). */
function pills(text: string): { labels: { label: string; described: boolean }[]; bare: number } {
  const labels = tags(text, 'KeptHereLabel', 'kept-here-label').map((t) => {
    const label = /\blabel="([^"]*)"/.exec(t.attrs)?.[1] ?? '';
    const rest = text.slice(t.end);
    const rowEnd = Math.min(...['</label>', '</div>'].map((e) => rest.indexOf(e)).filter((i) => i >= 0));
    return { label, described: rest.slice(0, rowEnd).includes(':aria-description="THIS_DEVICE_DESCRIPTION"') };
  });
  const bare = tags(text, 'ThisDevice', 'this-device').filter((t) => !/\bsentence\b/.test(t.attrs)).length;
  return { labels, bare };
}

describe('the "This device" pill on Settings’ rows', () => {
  it('[UI-120] the check reads a row’s label wherever it is written, its control’s description, and a bare pill in either case', () => {
    const row = (control: string) => `<div class="row"><KeptHereLabel class="x" label="Theme" />${control}</div>`;
    expect(pills(row('<select :aria-description="THIS_DEVICE_DESCRIPTION" />')).labels).toEqual([
      { label: 'Theme', described: true },
    ]);
    expect(pills(`${row('<select />')}<select :aria-description="THIS_DEVICE_DESCRIPTION" />`).labels).toEqual([
      { label: 'Theme', described: false }, // the next row's description isn't this row's
    ]);
    expect(pills('<ThisDevice sentence />\n<ThisDevice class="x" />\n<this-device />').bare).toBe(2);
  });

  it('[UI-120] every row core’s list names is drawn with the pill exactly once, its control described, and a pill on no other row', () => {
    const files = readSources(REPO_ROOT, ['packages/ui/src/components/**/*.vue']).map((f) => ({
      path: f.path,
      found: pills(codeOf(f.path, f.content)),
    }));
    const drawn = files.flatMap((f) => f.found.labels);
    expect(drawn.map((d) => d.label).sort()).toEqual([...SETTINGS_KEPT_HERE.values()].flat().sort());
    expect(drawn.filter((d) => !d.described && !NO_CONTROL.has(d.label))).toEqual([]);
    const bare = files.filter((f) => f.found.bare > 0).map((f) => f.path);
    expect(bare).toEqual(['packages/ui/src/components/KeptHereLabel.vue']);
  });
});
