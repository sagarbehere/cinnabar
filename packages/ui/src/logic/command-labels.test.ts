/// <reference types="vite/client" />
// [UI-61] Q77 (R-271): a CommandButton's `label` is for a name that isn't its command's title; one that is the
// title is written again, and drifts when the title changes. This reads every component's CommandButton tags
// and fails on a written-out `label` equal to the title the registry gives its command. A bound `:label` is
// worked out at run time, so it isn't read here.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { commandTitle, createDefaultRegistry, NOTHING_LOADED, type CommandId } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { codeOf } from '../../../../scripts/lib/comments';

const ROOT = join(__dirname, '../../../..');
const DIRS = ['packages/ui/src/components', 'packages/ui/src/stories', 'apps/app/src'];

const vueFiles = (dir: string) =>
  readdirSync(join(ROOT, dir), { withFileTypes: true, recursive: true })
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
    expect(writtenLabels('<CommandButton label="A" class="x"\n  command="a.b">')).toEqual([
      { command: 'a.b', label: 'A' },
    ]);
    expect(writtenLabels('<CommandButton command="a.b" :label="x" aria-label="A">')).toEqual([]);
    expect(writtenLabels('<CommandButton command="a.b" @click="() => n > 1" label="A">')).toEqual([
      { command: 'a.b', label: 'A' },
    ]);
  });

  it('[UI-61] is never its command’s own title (Q77, R-271)', () => {
    const registry = createDefaultRegistry();
    const repeated = DIRS.flatMap(vueFiles).flatMap((file) =>
      writtenLabels(codeOf(file, readFileSync(join(ROOT, file), 'utf8'))).flatMap(({ command, label }) => {
        const c = registry.get(command as CommandId);
        return c && commandTitle(c, NOTHING_LOADED) === label ? [`${file}: ${command} “${label}”`] : [];
      }),
    );
    expect(repeated).toEqual([]);
  });

  /** Each CommandButton whose shown text is written out (no `{{ }}`, no tag inside): its command and that text (review of R-444). */
  function writtenTexts(text: string): { command: string; shown: string; label?: string }[] {
    return [...text.matchAll(/<CommandButton\b/g)].flatMap((m) => {
      const start = m.index + m[0].length;
      const attrs = attributesFrom(text, start);
      const command = /(?:^|\s)command="([^"]+)"/.exec(attrs)?.[1];
      const after = start + attrs.length + 1;
      // an icon beside the words, a span around them, and a span holding only `{{ keys }}` aren't the words (review F2 of 6257803, F4 of 76ba018)
      // its closing tag as the formatter may write it, `</CommandButton` and `>` on the next line
      const shown = text
        .slice(after, after + text.slice(after).search(/<\/CommandButton\s*>/))
        .replace(/<Icon\b[^>]*\/>/g, '')
        .replace(/<span\b[^>]*>\s*\{\{[^}]*\}\}\s*<\/span>/g, '')
        .replace(/<\/?span\b[^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      const label = /(?:^|\s)label="([^"]+)"/.exec(attrs)?.[1];
      return command && !attrs.trimEnd().endsWith('/') && shown && !/[{<]/.test(shown)
        ? [{ command, shown, ...(label ? { label } : {}) }]
        : [];
    });
  }

  /** Shown words that are a short form of the title, by command and words: the spec's own word for the control, each with where. */
  const SHORT_FORMS: Record<string, string> = {
    'help.filterSyntax Syntax': 'the quick filter’s link to Help’s syntax page, beside its field ([UI-59])',
    'settings.textSize aA': 'the text size control’s glyph ([UI-94])',
    'data.erase Erase…': '[UI-93]’s word, in Settings → Data',
    'sync.remove Remove sync…': '[UI-79]’s word, in Settings → Sync',
    'app.update Reload': '[UI-81]’s word, in the update banner beside its sentence',
    'selection.done Done': '[UI-85]’s word, in the selection mode’s header',
    'help.clearDiagnostics Clear': '[UI-116]’s word, beside Copy in Help → Diagnostics',
  };

  it('[UI-61] shows its command’s title (or its own written `label`, Q77) when its text is written out, or a short form with a reason (§3; R-444, where “Open System Settings” stood for “Open macOS notification settings”)', () => {
    expect(writtenTexts('<CommandButton command="a.b" class="x">Open it</CommandButton>')).toEqual([
      { command: 'a.b', shown: 'Open it' },
    ]);
    expect(writtenTexts('<CommandButton command="a.b" class="x"\n  >Open it</CommandButton\n>')).toEqual([
      { command: 'a.b', shown: 'Open it' },
    ]);
    expect(writtenTexts('<CommandButton v-slot="{ label }" command="a.b">{{ label }}</CommandButton>')).toEqual([]);
    expect(
      writtenTexts('<CommandButton command="a.b"><Icon name="plus" /> <span class="t">New view</span></CommandButton>'),
    ).toEqual([{ command: 'a.b', shown: 'New view' }]);
    const registry = createDefaultRegistry();
    const used = new Set<string>();
    const other = DIRS.flatMap(vueFiles).flatMap((file) =>
      writtenTexts(codeOf(file, readFileSync(join(ROOT, file), 'utf8'))).flatMap(({ command, shown, label }) => {
        const c = registry.get(command as CommandId);
        if (`${command} ${shown}` in SHORT_FORMS) used.add(`${command} ${shown}`);
        return c &&
          commandTitle(c, NOTHING_LOADED) !== shown &&
          shown !== label &&
          !(`${command} ${shown}` in SHORT_FORMS)
          ? [`${file}: ${command} “${shown}”`]
          : [];
      }),
    );
    expect(other).toEqual([]);
    expect(Object.keys(SHORT_FORMS).filter((k) => !used.has(k))).toEqual([]); // a short form whose button has gone leaves the list
  });
});

describe('a command’s title written again in ui logic', () => {
  /** Every ui logic module but tests, loaded as the app loads it: a copy of a title shown by any form (a box's text, an aria-label) is caught here, not by reading tags (R-483, lesson 8). */
  const modules = import.meta.glob<Record<string, unknown>>(['./*.ts', '!./*.test.ts'], { eager: true });

  it('[UI-61] no exported text equals a command’s title: the words come from core, beside the command (§3, R-483)', () => {
    expect(Object.keys(modules).length).toBeGreaterThan(20);
    const titles = new Map(
      createDefaultRegistry()
        .all()
        .map((c) => [commandTitle(c, NOTHING_LOADED), c.id]),
    );
    const copies = Object.entries(modules).flatMap(([file, m]) =>
      Object.entries(m).flatMap(([name, v]) =>
        typeof v === 'string' && titles.has(v) ? [`${file} ${name} “${v}” (${titles.get(v)})`] : [],
      ),
    );
    expect(copies).toEqual([]);
  });
});

describe('a command’s title written again in a component’s text', () => {
  /** The commands a component runs by id (`run('…'`), and its template's written-out texts outside a CommandButton (which shows a title by right, above). */
  function textsBesideRuns(text: string): { runs: string[]; texts: string[] } {
    const runs = [...text.matchAll(/\brun\(\s*'([\w.]+)'/g)].map((m) => m[1]!);
    const template = /<template>([\s\S]*)<\/template>/.exec(text)?.[1] ?? '';
    const outside = template.replace(/<CommandButton\b[\s\S]*?<\/CommandButton>/g, '');
    const texts = [...outside.matchAll(/>([^<>{}]+)</g)].map((m) => m[1]!.replace(/\s+/g, ' ').trim()).filter(Boolean);
    return { runs, texts };
  }

  it('reads the commands run and the texts, leaving a CommandButton’s and a bound one', () => {
    expect(
      textsBesideRuns(
        `<template><label><Switch @change="run('a.b', {})" /><span>Set it</span><CommandButton command="c.d">Do</CommandButton>{{ x }}</label></template>`,
      ),
    ).toEqual({ runs: ['a.b'], texts: ['Set it'] });
  });

  it('[UI-61] never shows, as written-out text, the title of a command the same component runs: the words come from core (§3, review F1 of 6ab6529)', () => {
    const registry = createDefaultRegistry();
    const copies = DIRS.flatMap(vueFiles).flatMap((file) => {
      const { runs, texts } = textsBesideRuns(codeOf(file, readFileSync(join(ROOT, file), 'utf8')));
      return runs.flatMap((id) => {
        const c = registry.get(id as CommandId);
        const title = c && commandTitle(c, NOTHING_LOADED);
        return title && texts.includes(title) ? [`${file}: ${id} “${title}”`] : [];
      });
    });
    expect(copies).toEqual([]);
  });
});
