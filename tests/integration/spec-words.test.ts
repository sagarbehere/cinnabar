import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitLines } from '../../scripts/lib/git';
import { codeOf } from '../../scripts/lib/comments';
import { isTestCode, REPO_ROOT } from '../../scripts/lib/paths';

// R-156 (Q77 c): a sentence the spec words that reports a state is built in core, beside its state's owner, not
// in a component or the app. A sentence of the spec found word for word in one is a failure, unless it is a label
// (a control's name, a placeholder, a box's description), listed below with why.

/** A quoted phrase that counts as a sentence: it ends as one, or has more than four words. */
const isSentence = (q: string): boolean => /[.!?]$/.test(q) || q.trim().split(/\s+/).length > 4;

/** The spec's quoted sentences, in “curly” or "straight" quotes; apostrophes read as one. */
export function specSentences(markdown: string): string[] {
  const quoted = [...markdown.matchAll(/["“]([^"“”\n]{8,160})["”]/g)].map((m) => (m[1] as string).replace(/’/g, "'"));
  return [...new Set(quoted.filter(isSentence))];
}

/**
 * A file's code without its comments, read as its language (a sentence named in a comment is no copy), apostrophes
 * read as one, and each run of whitespace as one space: a template's text wraps where the formatter breaks it, and is
 * drawn as one line.
 */
export const codeText = (file: string, code: string): string =>
  codeOf(file, code).replace(/’/g, "'").replace(/\s+/g, ' ');

/** Each spec sentence found in a file, as `sentence → file`. */
export function copiesOf(sentences: readonly string[], files: Readonly<Record<string, string>>): string[] {
  return sentences.flatMap((s) =>
    Object.entries(files)
      .filter(([, code]) => code.includes(s))
      .map(([f]) => `${s} → ${f}`),
  );
}

/** Labels the spec quotes, written where they are drawn, and why each isn't a state's sentence. */
const LABELS: Record<string, string> = {
  'Show as a chip by default': 'the checkbox’s name in Settings → Properties, and the view editor naming that checkbox',
  'Deletes the view, not its tasks': 'the description of Settings → Views’ Delete box',
  'Click to keep as text': 'the tooltip of a quick-entry tint ([UI-68]): what a click does, no state',
  'Drop between views to move it': 'the hint pill of a view’s drag in the sidebar ([UI-115]): what to do, no state',
  'Drop between groups to move it': 'the hint pill of a sidebar group’s drag ([UI-115]): what to do, no state',
  'Any filter (#calls, do <= today, priority >= P2, …) or words from a title': 'the quick filter’s placeholder',
  'Forgets the relay. This device keeps its data; to sync again, set up sync.':
    'the description of Settings → Sync’s Remove box',
  'Shows a code your other device scans to join this account.': 'the description of Settings → Sync’s Add a device box',
  'This device keeps its data to itself. Sync this account to your other devices, or join an account you use on another device.':
    'the note under Settings → Sync’s Set up sync… button',
  'This device syncs through it.': 'the note under Settings → Sync’s Relay row ([UI-77], R-186)',
};

const spec = gitLines(['ls-files', 'docs/spec/*.md'], { cwd: REPO_ROOT })
  .map((f) => readFileSync(join(REPO_ROOT, f), 'utf8'))
  .join('\n');
const sources = Object.fromEntries(
  gitLines(['ls-files', 'packages/ui/src/components/*.vue', 'apps/*/src/*.ts', 'apps/*/src/*.vue'], { cwd: REPO_ROOT }) // git's `*` crosses `/`
    .filter((f) => !isTestCode(f))
    .map((f) => [f, codeText(f, readFileSync(join(REPO_ROOT, f), 'utf8'))]),
);

describe('spec sentences outside core (R-156, Q77)', () => {
  it('reads both quote forms, sentences only, and ignores comments', () => {
    expect(
      specSentences('says “Sync is off: this device keeps its data to itself.” and "Needs a title" or "Delete task"'),
    ).toEqual(['Sync is off: this device keeps its data to itself.']);
    expect(specSentences('the toast "Renamed #wrk to #work · 7 tasks · Undo"')).toEqual([
      'Renamed #wrk to #work · 7 tasks · Undo',
    ]);
    expect(specSentences('“The app’s data isn’t kept.”')).toEqual(["The app's data isn't kept."]);
    expect(
      copiesOf(['A new task already matches this view.'], {
        'a.vue': codeText(
          'a.vue',
          '<!-- A new task already matches this view. -->\n<script setup lang="ts">\n// A new task already matches this view.\n</script>\n',
        ),
      }),
    ).toEqual([]);
    expect(
      copiesOf(['A new task already matches this view.'], {
        'a.vue': codeText('a.vue', '<p>A new task already matches this view.</p> // https://x\n'),
      }),
    ).toEqual(['A new task already matches this view. → a.vue']);
    // a template's sentence the formatter wrapped is still a copy
    expect(
      copiesOf(['A new task already matches this view.'], {
        'a.vue': codeText('a.vue', '<p>\n  A new task already\n  matches this view.\n</p>\n'),
      }),
    ).toEqual(['A new task already matches this view. → a.vue']);
  });

  it('finds no sentence of the spec written in a component or the app, but the listed labels', () => {
    const found = copiesOf(specSentences(spec), sources).filter(
      (c) => !Object.keys(LABELS).some((l) => c.startsWith(`${l} → `)),
    );
    expect(found).toEqual([]);
  });

  it('lists only labels the spec still quotes and the code still writes', () => {
    const sentences = specSentences(spec);
    const copies = copiesOf(sentences, sources);
    expect(
      Object.keys(LABELS).filter((l) => !sentences.includes(l) || !copies.some((c) => c.startsWith(`${l} → `))),
    ).toEqual([]);
  });
});
