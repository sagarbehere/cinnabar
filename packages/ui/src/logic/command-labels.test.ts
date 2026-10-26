// [UI-61] Q77 (R-271): a CommandButton's `label` is for a name that isn't its command's title; one that is the
// title is written again, and drifts when the title changes. This reads every component's CommandButton tags
// and fails on a written-out `label` equal to the title the registry gives its command. A bound `:label` is
// worked out at run time, so it isn't read here.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { commandTitle, createDefaultRegistry, NOTHING_LOADED, type CommandId } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../../../..');
const DIRS = ['packages/ui/src/components', 'packages/ui/src/stories', 'apps/app/src'];

const vueFiles = (dir: string) => readdirSync(join(ROOT, dir), { withFileTypes: true, recursive: true })
  .filter((e) => e.isFile() && e.name.endsWith('.vue'))
  .map((e) => relative(ROOT, join(e.parentPath, e.name)));

/** A tag's attributes from `start`, to its closing `>`: one inside a quoted value (`@click="() => a > b"`) is the value's (review F1 of 2423cda). */
function attributesFrom(text: string, start: number): string {
  let quote: string | null = null;
  for (let i = start; i < text.length; i++) {
    const c = text[i]!;
    if (quote) quote = c === quote ? null : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return text.slice(start, i);
  }
  return text.slice(start);
}

/** Each CommandButton tag's written-out command and label, attributes in any order and over several lines. */
function writtenLabels(text: string): { command: string; label: string }[] {
  return [...text.matchAll(/<CommandButton\b/g)].flatMap((m) => {
    const attrs = attributesFrom(text, m.index + m[0].length);
    const command = /(?:^|\s)command="([^"]+)"/.exec(attrs)?.[1];
    const label = /(?:^|\s)label="([^"]+)"/.exec(attrs)?.[1];
    return command && label ? [{ command, label }] : [];
  });
}

describe('a CommandButton’s label', () => {
  it('reads the written-out command and label in any order, and leaves a bound one', () => {
    expect(writtenLabels('<CommandButton label="A" class="x"\n  command="a.b">')).toEqual([{ command: 'a.b', label: 'A' }]);
    expect(writtenLabels('<CommandButton command="a.b" :label="x" aria-label="A">')).toEqual([]);
    expect(writtenLabels('<CommandButton command="a.b" @click="() => n > 1" label="A">')).toEqual([{ command: 'a.b', label: 'A' }]);
  });

  it('[UI-61] is never its command’s own title (Q77, R-271)', () => {
    const registry = createDefaultRegistry();
    const repeated = DIRS.flatMap(vueFiles).flatMap((file) => writtenLabels(readFileSync(join(ROOT, file), 'utf8')).flatMap(({ command, label }) => {
      const c = registry.get(command as CommandId);
      return c && commandTitle(c, NOTHING_LOADED) === label ? [`${file}: ${command} “${label}”`] : [];
    }));
    expect(repeated).toEqual([]);
  });
});
