import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib/paths';

const configFile = join(REPO_ROOT, 'stylelint.arch.config.js');

/** The warnings of `rule` for one declaration in a component's style, as a .vue file's block and as its own .css. */
async function warnings(declaration: string, rule: string): Promise<number[]> {
  const css = `.probe { ${declaration}; }`;
  const vue = `<template><div /></template>\n<style scoped>\n${css}\n</style>\n`;
  const count = async (code: string, path: string) => {
    const result = await stylelint.lint({ code, configFile, codeFilename: join(REPO_ROOT, path) });
    return (result.results[0]?.warnings ?? []).filter((w) => w.rule === rule).length;
  };
  return [
    await count(css, 'packages/ui/src/components/Probe.css'),
    await count(vue, 'packages/ui/src/components/Probe.vue'),
  ];
}

// [UI-118] ADR 237 decision 10: what the spacing and line-height rules catch, and what they let through (lesson 8).
describe('the design system’s style rules', () => {
  const spacing = 'declaration-property-value-disallowed-list';
  const leading = 'declaration-property-value-allowed-list';

  it('[UI-118] catches spacing in pixels off the scale, in every spacing property and form', async () => {
    for (const d of [
      'padding: 10px',
      'padding: 0 var(--space-3) 6px',
      'margin-top: 14px',
      'margin-inline: 8px',
      'gap: 4px 8px',
      'row-gap: 2px',
      'column-gap: 12px',
      'padding-left: calc(var(--space-2) + 3px)',
      // a pull back in pixels, which goes stale when the padding it undoes changes
      'margin-left: -14px',
      'margin: -8px 0 0',
      'margin: 0 0 var(--space-3) -4px',
      'margin-top: calc(-1 * 12px)',
      'margin-top: -0.5px',
    ])
      expect(await warnings(d, spacing), d).toEqual([1, 1]);
  });

  it('[UI-118] lets through the tokens, zero, a hairline, a pull back made of tokens and pixels outside spacing', async () => {
    for (const d of [
      'padding: var(--space-2) var(--margin-screen)',
      'margin: 0',
      'margin: 0px 0 0',
      'padding-left: 1px',
      'gap: 1.5px',
      'margin: -1px',
      'margin-left: calc(-1 * var(--space-3))',
      'margin-left: calc(-1 * var(--chevron-box))',
      'margin-inline-start: calc(var(--bar-chevron) * -0.375)',
      'margin-left: calc(var(--space-2) - var(--row-body-gap))',
      'padding-left: calc(var(--icon-xl) * var(--icon-scale) + var(--space-3))',
      'border-width: 2px',
    ])
      expect(await warnings(d, spacing), d).toEqual([0, 0]);
  });

  it('[UI-118] a component’s own custom property holds no pixels but 0: a size in one escapes every size rule', async () => {
    for (const d of ['--add-tag-size: 18px', '--x: calc(var(--icon-s) + 2px)', '--x: 0.5px'])
      expect(await warnings(d, spacing), d).toEqual([1, 1]);
    for (const d of [
      '--add-tag-size: calc(var(--icon-s) * var(--icon-scale) + 2 * var(--space-half))',
      '--dialog-pad: 0px',
      '--dialog-top: 22vh',
      '--tags-gap: var(--space-2)',
      '--c: 37.7',
    ])
      expect(await warnings(d, spacing), d).toEqual([0, 0]);
  });

  it('[UI-118] a line’s height is one of the three, the entry’s, 0, 1 or a length made of tokens; nothing else', async () => {
    for (const d of ['line-height: 1.4', 'line-height: 1.15', 'line-height: normal', 'line-height: var(--text-body)'])
      expect(await warnings(d, leading), d).toEqual([1, 1]);
    for (const d of [
      'line-height: var(--leading-text)',
      'line-height: var(--leading-display)',
      'line-height: var(--entry-line)',
      'line-height: 1',
      'line-height: 0',
      'line-height: max(var(--field-h), var(--press-min))',
    ])
      expect(await warnings(d, leading), d).toEqual([0, 0]);
  });
});
