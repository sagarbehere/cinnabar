import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib/paths';

const configFile = join(REPO_ROOT, 'stylelint.arch.config.js');

// ADR 172 decision 4: a size's length comes from a token. What the rule must catch, and what it must let through (lesson 8).
const sizeWarnings = async (code: string, file: string) =>
  ((await stylelint.lint({ code, configFile, codeFilename: join(REPO_ROOT, file) })).results[0]?.warnings ?? []).filter(
    (w) => w.rule === 'declaration-property-unit-allowed-list',
  );
const flagged = async (decl: string): Promise<boolean> =>
  (await sizeWarnings(`.a { ${decl}; }`, 'packages/ui/src/components/Probe.css')).length > 0;

describe('the size rule (ADR 172)', () => {
  it('catches a length written in a component, alone or inside a function', async () => {
    for (const d of [
      'width: 248px',
      'min-height: 44px',
      'max-width: min(440px, 92vw)',
      'height: calc(var(--row-h) - 4px)',
      'width: 2em',
      'max-height: 10rem',
    ]) {
      expect(await flagged(d), d).toBe(true);
    }
  });

  it('lets through a token, a relative unit, a keyword and other properties', async () => {
    for (const d of [
      'width: var(--sidebar-w)',
      'width: 100%',
      'height: 0',
      'width: auto',
      'max-width: none',
      'width: 1fr',
      'max-height: 52vh',
      'min-height: 100dvh',
      'height: 3lh',
      'width: min-content',
      'padding: 4px',
      'gap: 16px',
    ]) {
      expect(await flagged(d), d).toBe(false);
    }
  });

  it('R-333: refuses a line-height in a length, and lets through one from the text or a token', async () => {
    for (const d of ['line-height: 18px', 'line-height: 1.2rem', 'line-height: calc(var(--field-h) - 2px)'])
      expect(await flagged(d), d).toBe(true);
    for (const d of [
      'line-height: 1.5',
      'line-height: normal',
      'line-height: var(--row-h)',
      'line-height: max(var(--field-h), var(--press-min))',
      'line-height: inherit',
    ])
      expect(await flagged(d), d).toBe(false);
  });

  it('reads a component’s <style> block and a style attribute, where most sizes are written', async () => {
    const vue =
      '<template><div style="width: 20px"></div></template>\n<style scoped>\n.a { width: 248px; }\n.b { width: var(--pane-w); }\n</style>\n';
    expect((await sizeWarnings(vue, 'packages/ui/src/components/Probe.vue')).length).toBe(2);
  });

  it('leaves tokens.css and the reset alone: the lengths are written there, and the reset is kept as shipped', async () => {
    expect(await sizeWarnings(':root { --pane-w: 408px; } .a { width: 408px; }', 'packages/ui/tokens.css')).toEqual([]);
    expect(await sizeWarnings('.a { max-width: 100px; }', 'packages/ui/src/styles/reset.css')).toEqual([]);
  });
});
