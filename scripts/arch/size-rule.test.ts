import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib/paths';

const configFile = join(REPO_ROOT, 'stylelint.arch.config.js');

// ADR 172 decision 4: a size's length comes from a token. What the rule must catch, and what it must let through (lesson 8).
const sizeWarnings = async (code: string, file: string) =>
  ((await stylelint.lint({ code, configFile, codeFilename: join(REPO_ROOT, file) })).results[0]?.warnings ?? []).filter((w) => w.rule === 'declaration-property-unit-allowed-list');
const flagged = async (decl: string): Promise<boolean> => (await sizeWarnings(`.a { ${decl}; }`, 'packages/ui/src/components/Probe.css')).length > 0;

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

  it('reads a component’s <style> block and a style attribute, where most sizes are written', async () => {
    const vue = '<template><div style="width: 20px"></div></template>\n<style scoped>\n.a { width: 248px; }\n.b { width: var(--pane-w); }\n</style>\n';
    expect((await sizeWarnings(vue, 'packages/ui/src/components/Probe.vue')).length).toBe(2);
  });

  it('leaves tokens.css and the reset alone: the lengths are written there, and the reset is kept as shipped', async () => {
    expect(await sizeWarnings(':root { --pane-w: 408px; } .a { width: 408px; }', 'packages/ui/tokens.css')).toEqual([]);
    expect(await sizeWarnings('.a { max-width: 100px; }', 'packages/ui/src/styles/reset.css')).toEqual([]);
  });
});

// Ad blockers hide `ad-…` classes (the owner's Firefox hid Add a device's QR code, 2026-10-31): what the rule catches and lets through.
describe('the ad-blocker-safe class rule', () => {
  const classWarnings = async (code: string) =>
    ((await stylelint.lint({ code, configFile, codeFilename: join(REPO_ROOT, 'packages/ui/src/components/Probe.css') })).results[0]?.warnings ?? []).filter((w) => w.rule === 'selector-class-pattern');
  it('catches a class that starts like an ad’s', async () => {
    for (const c of ['.ad-code', '.ads-list', '.ad', '.x .ad-note']) expect((await classWarnings(`${c} { color: inherit; }`)).length, c).toBe(1);
  });
  it('lets through a class that only contains the letters', async () => {
    for (const c of ['.add-device-code', '.address', '.pad-row', '.head', '.badge']) expect((await classWarnings(`${c} { color: inherit; }`)).length, c).toBe(0);
  });
});
