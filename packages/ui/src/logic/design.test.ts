import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computed } from 'vue';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { contrastRatio, readThemes } from './contrast';
import { resolveTheme, startTheme, THEME_KEY, type ThemeHost } from './theme';

const tokens = readThemes(readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8'));

describe('design tokens', () => {
  it('[UI-33] text contrast is at least 4.5:1 in both themes', () => {
    const text = ['ink', 'mute', 'acc', 'red'];
    const surfaces = ['bg', 'side', 'pane', 'row-sel', 'nav-sel', 'chip'];
    for (const theme of ['light', 'dark'] as const) {
      for (const fg of text) {
        for (const bg of surfaces) {
          if ((fg === 'acc' || fg === 'red') && (bg === 'chip' || bg === 'nav-sel')) continue; // never combined in the design
          // Muted text on the selected sidebar item is 4.36:1 in light mode, so that item's count uses ink (ui.md → Deviations).
          if (fg === 'mute' && bg === 'nav-sel') continue;
          expect(contrastRatio(tokens[theme][fg]!, tokens[theme][bg]!), `${theme}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      expect(contrastRatio(tokens[theme].acc!, tokens[theme]['acc-soft']!), `${theme}: acc on acc-soft`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('[UI-17] the linger time is defined once, in logic/timing.ts', () => {
    // Anything like `lingerMs ?? 10_000` or `durationMs: 5000` elsewhere would be a second definition.
    const literal = /(linger|duration)Ms\s*(\?\?|:|=)\s*[\d_]+/i;
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|vue)$/.test(name) && !name.endsWith('.test.ts') && !path.endsWith(join('logic', 'timing.ts'))) {
          readFileSync(path, 'utf8').split('\n').forEach((line, i) => literal.test(line) && offenders.push(`${path}:${i + 1}`));
        }
      }
    };
    for (const dir of ['../../src', '../../../../apps/app/src']) walk(new URL(dir, import.meta.url).pathname);
    expect(offenders).toEqual([]);
  });

  it('[UI-56] a narrow list is one width everywhere: 560px', () => {
    // A container query can't read a CSS variable, so each rule writes the width; they must agree.
    const dir = new URL('../components', import.meta.url).pathname;
    const widths = readdirSync(dir)
      .filter((name) => name.endsWith('.vue'))
      .flatMap((name) => [...readFileSync(join(dir, name), 'utf8').matchAll(/@container list \(width < (\d+)px\)/g)].map((m) => `${name}: ${m[1]}`));
    expect(widths.length, 'TaskList and TaskRow both narrow').toBeGreaterThanOrEqual(2);
    expect(widths.filter((w) => !w.endsWith(': 560'))).toEqual([]);
  });

  it('[UI-01] no raw color values outside tokens.css', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(vue|css|ts)$/.test(p) && !p.endsWith('.test.ts') && !p.endsWith('contrast.ts')) files.push(p);
      }
    };
    walk('packages/ui/src');
    walk('apps/app/src');
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b(?![\w-])|\b(rgba?|hsla?|oklch|oklab)\(/);
    }
  });
});

describe('theme', () => {
  it('[UI-02] follows the system setting, with a manual override stored locally', async () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    let dark = false;
    const listeners: (() => void)[] = [];
    const applied: string[] = [];
    const host: ThemeHost = { setTheme: (t) => applied.push(t), systemDark: () => dark, onSystemChange: (l) => (listeners.push(l), () => {}) };
    const local = createMemoryLocalState();
    const theme = await startTheme(host, local);
    dark = true;
    listeners.forEach((l) => l());
    await theme.set('light');
    expect(applied).toEqual(['light', 'dark', 'light']);
    expect(await local.get(THEME_KEY)).toBe('light');
    dark = false;
    listeners.forEach((l) => l());
    expect(applied.at(-1)).toBe('light'); // the override wins over the system
  });

  it('[UI-22] its preference is the one copy, and what reads it follows a change (R-11)', async () => {
    const host: ThemeHost = { setTheme: () => undefined, systemDark: () => false, onSystemChange: () => () => undefined };
    const theme = await startTheme(host, createMemoryLocalState());
    const shown = computed(() => theme.preference); // what Settings shows
    expect(shown.value).toBe('system');
    await theme.set('dark');
    expect(shown.value).toBe('dark');
  });
});
