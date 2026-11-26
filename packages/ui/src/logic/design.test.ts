import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computed } from 'vue';
import { OPTION_COLORS } from '@cinnabar/filter';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { contrastRatio, luminance } from '../testing';
import { readThemes, token } from './tokens';
import { ICON_STEPS, VIEW_TONES } from './icons';
import { groupBy, readLocal, TEXT_SIZE, TEXT_SIZES, THEME } from '@cinnabar/core';
import { startTextSize } from './text-size';
import { resolveTheme, startTheme, type ThemeHost } from './theme';
import { isTestFile, readSources, REPO_ROOT } from '../../../../scripts/lib/paths';

/**
 * ui's and the app's modules and components, stories and test helpers included (no colour or timing outside the tokens
 * and timing.ts anywhere), test files aside (D11: the path classes' one owner).
 */
const productSources = () =>
  readSources(REPO_ROOT, ['packages/ui/src/**/*.{ts,vue}', 'apps/app/src/**/*.{ts,vue}']).filter(
    (f) => !isTestFile(f.path),
  );

/** A length named in a module or a component's script: `const <NAME>_(PX|HEIGHT|WIDTH|GAP|SIZE|…) = <number>`, the form a token replaces. */
const lengthConstant = /\bconst [A-Z_]*(PX|HEIGHT|WIDTH|GAP|SIZE|MARGIN|EDGE|INSET|PAD) = \d/;

const tokens = readThemes(readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8'));

/** The raw colours in a file's text, its `<style>` blocks left out of a `.vue` file (stylelint checks those, R-123). */
function rawColours(text: string, file: string): string[] {
  const src = file.endsWith('.vue') ? text.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '') : text;
  return [...src.matchAll(/#[0-9a-fA-F]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab)\(/g)].map((m) => m[0]);
}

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
          expect(
            contrastRatio(tokens[theme][fg]!, tokens[theme][bg]!),
            `${theme}: ${fg} on ${bg}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
      expect(
        contrastRatio(tokens[theme].acc!, tokens[theme]['acc-soft']!),
        `${theme}: acc on acc-soft`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('[UI-02] [UI-72] a toast’s pill, a backdrop and the drag’s shadows are dark in both themes, and text on the pill is its own ink; never the text colour or the page’s, which turn over in the dark theme', () => {
    for (const theme of ['light', 'dark'] as const) {
      const t = tokens[theme];
      const value = (name: string) => {
        const v = token(t, name);
        return /^var\(--([\w-]+)\)$/.exec(v)?.[1] ? token(t, /^var\(--([\w-]+)\)$/.exec(v)![1]!) : v;
      };
      expect(contrastRatio(value('toast-ink'), value('toast')), `${theme}: toast-ink on toast`).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(luminance(value('toast')), `${theme}: the pill is a dark surface`).toBeLessThan(0.05);
      expect(luminance(value('shade')), `${theme}: backdrops and shadows are dark`).toBeLessThan(0.05);
    }
    const css = readSources(REPO_ROOT, ['packages/ui/**/*.{vue,css}', 'apps/app/src/**/*.{vue,css}']).filter(
      (f) => !isTestFile(f.path),
    );
    // the text colour as a surface, a backdrop or a shadow: light in the dark theme
    const inked = css.flatMap((f) =>
      [...f.content.matchAll(/(?:background(?:-color)?|box-shadow|--shadow-[\w-]+):[^;]*var\(--ink\)[^;]*;/g)].map(
        (m) => `${f.path}: ${m[0]}`,
      ),
    );
    expect(inked).toEqual([]);
    // text on the pill, in its rule or a rule under it: the pill's ink, never a page colour (review F1 of 14f8f065)
    const onPill = css.flatMap((f) => {
      const rules = [...f.content.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({
        selector: m[1]!.trim(),
        body: m[2]!,
      }));
      const pills = rules.filter((r) => /background:\s*var\(--toast\)/.test(r.body)).map((r) => r.selector);
      return rules
        .filter((r) => pills.some((p) => r.selector === p || r.selector.startsWith(`${p} `)))
        .flatMap((r) => [...r.body.matchAll(/(?:^|[;\s])color:\s*([^;]+);/g)].map((m) => m[1]!.trim()))
        .filter((c) => !c.includes('var(--toast-ink)') && c !== 'inherit')
        .map((c) => `${f.path}: ${c}`);
    });
    expect(onPill).toEqual([]);
  });

  it('[CMD-28] [UI-72] the layers stack in the order keys go: a modal above a toast, above a popover (ADR 132, Q56)', () => {
    const order = ['popover', 'toast', 'overlay', 'dialog', 'banner', 'drag', 'drag-callout'].map((l) =>
      Number(tokens.light[`layer-${l}`]),
    );
    expect(
      order.every((z, i) => Number.isInteger(z) && (i === 0 || z > (order[i - 1] as number))),
      order.join(' < '),
    ).toBe(true);
    // Each part is on its layer (review F1 of 8304346): the toast, and both modals' backdrop and surface.
    const layersOf = (file: string) =>
      [
        ...readFileSync(new URL(`../components/${file}`, import.meta.url), 'utf8').matchAll(
          /z-index:\s*var\(--layer-([a-z-]+)\)/g,
        ),
      ].map((m) => m[1]);
    expect(layersOf('Toast.vue')).toEqual(['toast']);
    const css = readFileSync(new URL('../styles/app.css', import.meta.url), 'utf8');
    const layerOfClass = (name: string) =>
      new RegExp(`^\\.${name} \\{[^}]*z-index:\\s*var\\(--layer-([a-z-]+)\\)`, 'm').exec(css)?.[1];
    expect([layerOfClass('modal-overlay'), layerOfClass('modal-dialog')]).toEqual(['overlay', 'dialog']);
    for (const file of ['ConfirmDialog.vue', 'PickerDialog.vue']) {
      const text = readFileSync(new URL(`../components/${file}`, import.meta.url), 'utf8');
      expect(
        [text.includes('class="modal-overlay"'), /class="[^"]*\bmodal-dialog\b/.test(text), layersOf(file)],
        file,
      ).toEqual([true, true, []]);
    }
  });

  it('[VIEW-15] every view tone has its one class in app.css, and app.css has no other (ADR 132, R-66)', () => {
    const css = readFileSync(new URL('../styles/app.css', import.meta.url), 'utf8');
    expect([...css.matchAll(/^\.tone-([a-z-]+) \{/gm)].map((m) => m[1]).sort()).toEqual([...VIEW_TONES].sort());
  });

  it('[DATA-12] every option colour is drawn: Settings → Properties has a dot for each, and no other (R-66)', () => {
    const css = readFileSync(new URL('../components/PropertyOptions.vue', import.meta.url), 'utf8');
    expect([...css.matchAll(/^\.dot\.([a-z]+) \{/gm)].map((m) => m[1]).sort()).toEqual([...OPTION_COLORS].sort());
  });

  it('[UI-01] a shared look is written only in app.css: no component rule repeats one (ADR 132, R-64)', () => {
    // A rule's declarations, comments left out. A shared class is fingerprinted by its declarations when it
    // has three or more; a component rule holding all of them is a copy. Its limit, on purpose: a copy that
    // changed one declaration, or a two-declaration look, passes (a looser match flags every rule that
    // happens to share a colour and a size; the review checklist's "owner" item covers those).
    const rules = (css: string) =>
      [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
        selector: (m[1] as string).trim(),
        decls: new Set(
          (m[2] as string)
            .split(';')
            .map((d) => d.trim().replace(/\s+/g, ' '))
            .filter(Boolean),
        ),
      }));
    const copies = (shared: string, component: string) => {
      const looks = rules(shared).filter((r) => r.decls.size >= 3);
      return rules(component).flatMap((r) =>
        looks
          .filter((l) => [...l.decls].every((d) => r.decls.has(d)))
          .map((l) => `${r.selector} repeats ${l.selector}`),
      );
    };
    // The guard itself: a copy is caught, a rule with only some of the look is not.
    const sample = '.look { color: red; font-weight: 600; letter-spacing: 1px; }';
    expect(copies(sample, '.mine { margin: 0; color: red; font-weight: 600; letter-spacing: 1px; }')).toEqual([
      '.mine repeats .look',
    ]);
    expect(copies(sample, '.mine { color: red; font-weight: 600; }')).toEqual([]);

    const app = readFileSync(new URL('../styles/app.css', import.meta.url), 'utf8');
    const dir = new URL('../components/', import.meta.url);
    const found = readdirSync(dir)
      .filter((f) => f.endsWith('.vue'))
      .flatMap((f) => {
        const text = readFileSync(new URL(f, dir), 'utf8');
        const style = [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
        return copies(app, style).map((c) => `${f}: ${c}`);
      });
    expect(found).toEqual([]);
  });

  it('[UI-17] the linger time is defined once, in logic/timing.ts', () => {
    // Anything like `lingerMs ?? 10_000` or `durationMs: 5000` elsewhere would be a second definition.
    const literal = /(linger|duration)Ms\s*(\?\?|:|=)\s*[\d_]+/i;
    const offenders: string[] = [];
    for (const f of productSources().filter((x) => x.path !== 'packages/ui/src/logic/timing.ts')) {
      f.content.split('\n').forEach((line, i) => literal.test(line) && offenders.push(`${f.path}:${i + 1}`));
    }
    expect(offenders).toEqual([]);
  });

  it('[UI-01] a length is a token, read where it is drawn: no module or component names one in pixels but timing.ts’s gestures', () => {
    const offenders: string[] = [];
    for (const f of productSources().filter((x) => x.path !== 'packages/ui/src/logic/timing.ts'))
      f.content.split('\n').forEach((line, i) => lengthConstant.test(line) && offenders.push(`${f.path}:${i + 1}`));
    expect(offenders).toEqual([]);
    expect(
      ['const LIST_MAX_HEIGHT = 360;', 'export const ROW_GAP = 4;', 'const ICON_SIZE = 17;'].map((l) =>
        lengthConstant.test(l),
      ),
    ).toEqual([true, true, true]);
    expect(['const COMPLETION_LIMIT = 12;', 'const PREVIEW_ROWS = 12;'].map((l) => lengthConstant.test(l))).toEqual([
      false,
      false,
    ]);
  });

  it('[UI-56] a narrow list is one width everywhere: 560px', () => {
    // A container query can't read a CSS variable, so each rule writes the width; they must agree.
    const dir = new URL('../components', import.meta.url).pathname;
    const widths = readdirSync(dir)
      .filter((name) => name.endsWith('.vue'))
      .flatMap((name) =>
        [...readFileSync(join(dir, name), 'utf8').matchAll(/@container list \(width < (\d+)px\)/g)].map(
          (m) => `${name}: ${m[1]}`,
        ),
      );
    expect(widths.length, 'TaskList and TaskRow both narrow').toBeGreaterThanOrEqual(2);
    expect(widths.filter((w) => !w.endsWith(': 560'))).toEqual([]);
  });

  it('[UI-88] the room under the top inset is the marked root’s alone, upright, and every top inset takes it (the iPhone check’s L1)', () => {
    const css = readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8');
    expect(tokens.light['top-haze']).toBe('0px'); // a Safari tab, a desktop, the Mac app
    expect(tokens.light['safe-top']).toContain('var(--top-haze)'); // the app, its banners and its sheets keep below `--safe-top`
    const set = [...css.matchAll(/--top-haze:\s*([^;]+);/g)].map((m) => m[1]);
    expect(set).toEqual(['0px', '28px']);
    expect(css).toMatch(/@media \(orientation: portrait\) \{\s*\[data-hazed-top\] \{\s*--top-haze: 28px;[^}]*\}\s*\}/); // `markHazedTop`'s mark
  });

  it('[UI-21] [UI-87] each named container narrows at one width wherever it is queried; the editor’s is 720px (D88, R-309, R-352)', () => {
    // A container query can't read a CSS variable, so each rule writes the width; every rule on one container must agree.
    // Read from every component, not a list: DropRulesEditor's 560px on the editor slipped past a list of two files (R-352).
    const queries = readSources(REPO_ROOT, ['packages/ui/src/components/**/*.vue']).flatMap((f) =>
      [...f.content.matchAll(/@container ([a-z-]+) \(width < (\d+)px\)/g)].map((m) => ({
        name: m[1]!,
        width: m[2]!,
        file: f.path,
      })),
    );
    // One file may narrow a container in steps (the view editor's 1000px and 600px); several files narrowing one container must agree.
    const byName = [...groupBy(queries, (q) => q.name)].map(([name, qs]) => ({
      name,
      widths: new Set(qs.map((q) => q.width)),
      files: new Set(qs.map((q) => q.file)),
    }));
    expect(
      byName.filter((n) => n.files.size > 1 && n.widths.size > 1).map((n) => `${n.name}: ${[...n.widths].join(', ')}`),
    ).toEqual([]);
    expect([...(byName.find((n) => n.name === 'editor-main')?.widths ?? [])]).toEqual(['720']);
    expect(
      queries.filter((q) => q.name === 'editor-main').length,
      'ViewEditor, ViewLayout and DropRulesEditor narrow on it',
    ).toBeGreaterThanOrEqual(3);
  });

  it('[UI-88] what is shown is one reading: the sheet, the iPad’s dialog and `.shown-area` read its two tokens, and only the token adds the two tops (R-303)', () => {
    const app = readFileSync(new URL('../styles/app.css', import.meta.url), 'utf8');
    expect(tokens.light['shown-top-edge']).toBe('calc(var(--shown-top) + var(--safe-top))');
    expect(tokens.light['shown-h']).toContain('var(--shown-top-edge)');
    const rule = (selector: string) =>
      new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(app)?.[1] ?? '';
    expect(rule("[data-arrangement='phone'] .modal-dialog")).toMatch(/max-height: calc\(var\(--shown-h\)/);
    expect(rule("[data-arrangement='desktop'][data-keyboard] .modal-dialog")).toMatch(
      /top: calc\(var\(--shown-top-edge\)[^;]*;\s*max-height: calc\(var\(--shown-h\)/,
    );
    expect(rule('.shown-area')).toMatch(/top: var\(--shown-top-edge\);[^}]*height: var\(--shown-h\);/); // the sheet's base too (review F2 of f418c92)
    const readers = readSources(REPO_ROOT, ['packages/ui/**/*.{ts,vue,css}', 'apps/app/src/**/*.{ts,vue,css}'])
      .filter((f) => !isTestFile(f.path))
      .flatMap((f) => [...f.content.matchAll(/var\(--shown-top\)/g)].map(() => f.path));
    expect(readers).toEqual(['packages/ui/tokens.css']); // `--shown-top-edge`'s alone
  });

  it('[UI-05] the sidebar gives way below the sidebar, a pane and a list 444px wide: the shell’s width is theirs (D90), as the view editor’s is (D88)', () => {
    // A container query can't read a CSS variable, so the shell writes the sum; it must follow the two tokens.
    const shell = readFileSync(new URL('../components/AppShell.vue', import.meta.url), 'utf8');
    const widths = [...shell.matchAll(/@container shell \(width < (\d+)px\)/g)].map((m) => Number(m[1]));
    const px = (name: string) => parseFloat(tokens.light[name] ?? 'NaN');
    expect(widths).toEqual([px('sidebar-w') + px('pane-w') + 444]); // 1100px: every iPad upright (D90's amendment)
    // D88: the view editor's side column goes below its filter under the side column and a filter's 560px
    const editor = readFileSync(new URL('../components/ViewEditor.vue', import.meta.url), 'utf8');
    expect(/@container editor \(width < (\d+)px\)/.exec(editor)?.[1]).toBe(String(px('editor-side-w') + 560));
  });

  // R-123: stylelint is the one checker of CSS (`.css` files and `.vue` style blocks); this scan reads only what it
  // can't: TypeScript modules and a component's template and script (an inline style, a colour passed as a prop).
  it('[UI-01] no raw color values outside tokens.css, where stylelint doesn’t look', () => {
    const files = productSources();
    expect(files.some((f) => f.path.endsWith('.ts')) && files.some((f) => f.path.endsWith('.vue'))).toBe(true);
    for (const f of files) expect(rawColours(f.content, f.path), f.path).toEqual([]);
  });

  it('[UI-01] the scan finds a raw colour in a module or a template, and leaves style blocks to stylelint (R-123)', () => {
    expect(rawColours("export const ACCENT = '#ff6600';", 'x.ts')).toEqual(['#ff6600']);
    expect(
      rawColours(
        '<template><span :style="{ color: \'rgba(0, 0, 0, 0.5)\' }" /></template>\n<style scoped>\n.a { color: #fff; }\n</style>',
        'x.vue',
      ),
    ).toEqual(['rgba(']);
    expect(rawColours('<template><a href="#top" /></template>', 'x.vue')).toEqual([]);
  });

  it('[UI-01] [UI-32] every size and radius role is a step of the scale (a field’s on the phone with its floor), and the type steps are whole pixels, ascending (ADR 111)', () => {
    const declared = [
      ...readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8').matchAll(
        /^\s*--([a-z0-9-]+):\s*([^;]+);/gm,
      ),
    ].map((m) => [m[1]!, m[2]!.trim()] as const);
    const roles = (prefix: string) => declared.filter(([name]) => name.startsWith(prefix));
    expect(roles('text-').length).toBeGreaterThan(0);
    // [UI-32] the one other form: a step with the phone's floor, `max(<step>, var(--field-text-min))`, on a field's role only (R-260)
    const floored = /^max\(var\(--type-\d+\), var\(--field-text-min\)\)$/;
    expect(
      roles('text-').filter(
        ([name, value]) =>
          !/^var\(--type-\d+\)$/.test(value) && !(name.startsWith('text-field') && floored.test(value)),
      ),
    ).toEqual([]);
    expect(roles('radius-').length).toBeGreaterThan(0);
    expect(roles('radius-').filter(([, value]) => !/^var\(--round-(\d+|pill)\)$/.test(value))).toEqual([]);
    const steps = roles('type-')
      .sort(([a], [b]) => Number(a.slice(5)) - Number(b.slice(5)))
      .map(([, value]) => value);
    // [UI-94] ADR 184: each a whole pixel size scaled by the text size, rounded to whole pixels
    const scaled = /^round\((\d+)px \* var\(--title-scale\), 1px\)$/;
    expect(
      steps.every((value) => scaled.test(value)),
      steps.join(' '),
    ).toBe(true);
    const px = steps.map((value) => Number(scaled.exec(value)?.[1]));
    expect(px).toEqual([...px].sort((a, b) => a - b));
    // [UI-94] an icon's size is a step (`Icon`'s `size` takes no number): each a whole pixel at the default title, ascending,
    // and no other `--icon-<step>` beside them
    const icons = ICON_STEPS.map((s) => declared.find(([name]) => name === `icon-${s}`)?.[1] ?? 'missing');
    expect(
      icons.every((value) => /^\d+px$/.test(value)),
      icons.join(' '),
    ).toBe(true);
    expect(icons.map(parseFloat)).toEqual(icons.map(parseFloat).sort((a, b) => a - b));
    const stepLike = declared.filter(([name, value]) => name.startsWith('icon-') && /^\d+px$/.test(value));
    expect(stepLike.map(([name]) => name)).toEqual(ICON_STEPS.map((s) => `icon-${s}`));
  });

  it('[UI-94] the text size the stories draw at is core’s default, and the scale is drawn from a title’s 15px (ADR 184, D69)', () => {
    expect([
      tokens.light['title-size'],
      tokens.light['title-scale'],
      tokens.light['type-6'],
      tokens.light['text-body'],
    ]).toEqual([
      String(TEXT_SIZES.default),
      'calc(var(--title-size) / 15)',
      'round(15px * var(--title-scale), 1px)',
      'var(--type-6)',
    ]);
    // the icons were drawn at the default title: they scale from it, so they look as drawn until the size is changed
    expect(tokens.light['icon-scale']).toBe(`calc(var(--title-size) / ${TEXT_SIZES.default})`);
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
    const host: ThemeHost = {
      setTheme: (t) => applied.push(t),
      systemDark: () => dark,
      onSystemChange: (l) => (listeners.push(l), () => {}),
    };
    const local = createMemoryLocalState();
    const theme = await startTheme(host, local);
    dark = true;
    listeners.forEach((l) => l());
    await theme.set('light');
    expect(applied).toEqual(['light', 'dark', 'light']);
    expect(await local.get(THEME.key)).toBe('light');
    dark = false;
    listeners.forEach((l) => l());
    expect(applied.at(-1)).toBe('light'); // the override wins over the system
  });

  it('[UI-22] its preference is the one copy, and what reads it follows a change (R-11)', async () => {
    const host: ThemeHost = {
      setTheme: () => undefined,
      systemDark: () => false,
      onSystemChange: () => () => undefined,
    };
    const theme = await startTheme(host, createMemoryLocalState());
    const shown = computed(() => theme.value); // what Settings shows
    expect(shown.value).toBe('system');
    await theme.set('dark');
    expect(shown.value).toBe('dark');
  });

  it('[UI-02] [DATA-13] follows a preference another window of the device kept, without writing it again (ADR 167)', async () => {
    const applied: string[] = [];
    const host: ThemeHost = {
      setTheme: (t) => applied.push(t),
      systemDark: () => false,
      onSystemChange: () => () => undefined,
    };
    const local = createMemoryLocalState();
    const [one, other] = [await startTheme(host, local), await startTheme(host, local)];
    let writes = 0;
    local.onChange(() => (writes += 1));
    await one.set('dark');
    await other.follow();
    expect([other.value, applied.at(-1), writes]).toEqual(['dark', 'dark', 1]);
  });
});

describe('text size', () => {
  it('[UI-94] the kept size is applied on the root, the default with none kept, and Default forgets the choice (ADR 184)', async () => {
    const applied: number[] = [];
    const local = createMemoryLocalState();
    const size = await startTextSize({ setTextSize: (px) => applied.push(px) }, local);
    const shown = computed(() => size.value); // what Settings shows
    await size.set(21);
    expect([shown.value, await local.get(TEXT_SIZE.key)]).toEqual([21, 21]);
    await size.set(null);
    expect([shown.value, await readLocal(local, TEXT_SIZE), applied]).toEqual([
      TEXT_SIZES.default,
      undefined,
      [TEXT_SIZES.default, 21, TEXT_SIZES.default],
    ]);
  });

  it('[UI-94] a size kept is shown as every reader reads it, so this window and the others agree (R-269)', async () => {
    const applied: number[] = [];
    const local = createMemoryLocalState();
    const host = { setTextSize: (px: number) => void applied.push(px) };
    const [one, other] = [await startTextSize(host, local), await startTextSize(host, local)];
    await one.set(30);
    await other.follow();
    expect([one.value, other.value, applied.slice(2)]).toEqual([
      TEXT_SIZES.max,
      TEXT_SIZES.max,
      [TEXT_SIZES.max, TEXT_SIZES.max],
    ]);
  });

  it('[UI-94] a size is chosen while one is kept, the default’s own size included, and Default forgets it (R-270, D73)', async () => {
    const local = createMemoryLocalState();
    const size = await startTextSize({ setTextSize: () => undefined }, local);
    const chosen = computed(() => size.chosen); // what the panel's Default reads
    expect(chosen.value).toBe(false);
    await size.set(TEXT_SIZES.default);
    expect([chosen.value, size.value]).toEqual([true, TEXT_SIZES.default]);
    await size.set(null);
    expect([chosen.value, await readLocal(local, TEXT_SIZE)]).toEqual([false, undefined]);
    const other = await startTextSize(
      { setTextSize: () => undefined },
      createMemoryLocalState({ textSize: TEXT_SIZES.default }),
    );
    expect(other.chosen).toBe(true);
  });

  it('[UI-94] a size that can’t be kept isn’t shown: the window keeps showing what is kept (R-263)', async () => {
    const applied: number[] = [];
    const local = createMemoryLocalState({ textSize: 20 });
    const size = await startTextSize(
      { setTextSize: (px) => void applied.push(px) },
      { ...local, set: () => Promise.reject(new Error('full')) },
    );
    await expect(size.set(22)).rejects.toThrow('full');
    expect([size.value, applied]).toEqual([20, [20]]);
  });

  it('[UI-94] [DATA-13] follows a size another window of the device kept, without writing it again (ADR 167)', async () => {
    const applied: number[] = [];
    const local = createMemoryLocalState({ textSize: 14 });
    const host = { setTextSize: (px: number) => void applied.push(px) };
    const [one, other] = [await startTextSize(host, local), await startTextSize(host, local)];
    let writes = 0;
    local.onChange(() => (writes += 1));
    await one.set(20);
    await other.follow();
    expect([other.value, applied, writes]).toEqual([20, [14, 14, 20, 20], 1]);
  });
});
