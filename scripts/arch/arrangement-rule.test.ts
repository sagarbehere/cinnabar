import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib/paths';

const configFile = join(REPO_ROOT, 'stylelint.arch.config.js');

/** The arrangement rule's warnings for `code` in a file at `path` (a component's CSS, or a Vue component's style). */
async function arrangementWarnings(code: string, path: string): Promise<number> {
  const result = await stylelint.lint({ code, configFile, codeFilename: join(REPO_ROOT, path) });
  return (result.results[0]?.warnings ?? []).filter((w) => w.rule === 'selector-disallowed-list').length;
}

// ADR 172 decision 4: a component lays out by its own width (a container query), never by the app's arrangement. The rule
// covers a component's own stylesheet and its .vue file alike; what it catches, and what it lets through (lesson 8).
describe('the arrangement rule', () => {
  const css = (selector: string) => `${selector} { color: inherit; }`;
  const vue = (selector: string) => `<template><div /></template>\n<style scoped>\n${css(selector)}\n</style>\n`;

  it('catches a selector on the arrangement, in a component’s .css and in its .vue', async () => {
    for (const s of ['[data-arrangement="phone"] .row', ':root[data-arrangement] .panel']) {
      expect(await arrangementWarnings(css(s), 'packages/ui/src/components/Probe.css'), s).toBe(1);
      expect(await arrangementWarnings(vue(s), 'packages/ui/src/components/Probe.vue'), s).toBe(1);
    }
  });

  it('lets through a container query, other data attributes, and the arrangement outside the components', async () => {
    expect(
      await arrangementWarnings(
        '@container (width < 30rem) { .row { color: inherit; } }',
        'packages/ui/src/components/Probe.css',
      ),
    ).toBe(0);
    expect(await arrangementWarnings(css('[data-pointer="coarse"] .row'), 'packages/ui/src/components/Probe.css')).toBe(
      0,
    );
    expect(
      await arrangementWarnings(css('[data-arrangement="phone"] .frame'), 'packages/ui/src/styles/Probe.css'),
    ).toBe(0);
  });
});
