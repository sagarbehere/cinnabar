import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib/paths';

const configFile = join(REPO_ROOT, 'stylelint.arch.config.js');

// ADR 172 decision 4: a size's length comes from a token. What the rule must catch, and what it must let through (lesson 8).
async function flagged(decl: string): Promise<boolean> {
  const { results } = await stylelint.lint({ code: `.a { ${decl}; }`, configFile, codeFilename: join(REPO_ROOT, 'packages/ui/src/components/Probe.css') });
  return (results[0]?.warnings ?? []).some((w) => w.rule === 'declaration-property-unit-allowed-list');
}

describe('the size rule (ADR 172)', () => {
  it('catches a length written in a component, alone or inside a function', async () => {
    for (const d of ['width: 248px', 'min-height: 44px', 'max-width: min(440px, 92vw)', 'height: calc(var(--row-h) - 4px)', 'width: 2em', 'max-height: 10rem']) {
      expect(await flagged(d), d).toBe(true);
    }
  });

  it('lets through a token, a relative unit, a keyword and other properties', async () => {
    for (const d of ['width: var(--sidebar-w)', 'width: 100%', 'height: 0', 'width: auto', 'max-width: none', 'width: 1fr', 'max-height: 52vh', 'min-height: 100dvh', 'height: 3lh', 'width: min-content', 'padding: 4px', 'gap: 16px']) {
      expect(await flagged(d), d).toBe(false);
    }
  });

  it('leaves tokens.css alone: it is where the lengths are written', async () => {
    const { results } = await stylelint.lint({ code: ':root { --pane-w: 408px; } .a { width: 408px; }', configFile, codeFilename: join(REPO_ROOT, 'packages/ui/tokens.css') });
    expect((results[0]?.warnings ?? []).filter((w) => w.rule === 'declaration-property-unit-allowed-list')).toEqual([]);
  });
});
