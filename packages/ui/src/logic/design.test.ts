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
import { codeOf } from '../../../../scripts/lib/comments';
import { isTestFile, readSources, REPO_ROOT } from '../../../../scripts/lib/paths';

/**
 * ui's and the app's modules and components, stories and test helpers included (no colour or timing outside the tokens
 * and timing.ts anywhere), test files aside (D11: the path classes' one owner).
 */
const productSources = () =>
  codeSources(['packages/ui/src/**/*.{ts,vue}', 'apps/app/src/**/*.{ts,vue}']).filter((f) => !isTestFile(f.path));

/** A file's code, its comments blanked as its language reads them (`codeOf`): a pattern in a comment is none. */
const readCode = (url: URL): string => codeOf(url.pathname, readFileSync(url, 'utf8'));

/** The files the globs match from the repo root, each read as code (`readCode`). */
const codeSources = (globs: string[]) =>
  readSources(REPO_ROOT, globs).map((f) => ({ path: f.path, content: codeOf(f.path, f.content) }));

/** A length named in a module or a component's script: `const <NAME>_(PX|HEIGHT|WIDTH|GAP|SIZE|…) = <number>`, the form a token replaces. */
const lengthConstant = /\bconst [A-Z_]*(PX|HEIGHT|WIDTH|GAP|SIZE|MARGIN|EDGE|INSET|PAD) = \d/;

const tokens = readThemes(readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8'));

/** The raw colours in a file's text, its `<style>` blocks left out of a `.vue` file (stylelint checks those, R-123). */
function rawColours(text: string, file: string): string[] {
  const src = file.endsWith('.vue') ? text.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '') : text;
  return [...src.matchAll(/#[0-9a-fA-F]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab)\(/g)].map((m) => m[0]);
}

/** [UI-118] ADR 237 decision 6: the one family of heights that hold a line, by what each is for. */
const FAMILY = {
  'row-h': 'a task row',
  'list-row-h': 'a list’s row: the sidebar, Settings’ lists, a picker’s item',
  'menu-item-h': 'a menu’s item',
  'control-h': 'a button, a field, a select',
  'control-h-small': 'a segment, a small button, a day toggle, the pill',
};

/** [UI-118] [UI-32] The family's heights under a finger (decision 6's third column), held by their own test below. */
const FINGER_HEIGHTS = {
  'row-h-phone': 'a task row on the phone',
  'finger-h': 'a list row or a control under a finger',
};

/**
 * [UI-118] Heights that grow by the line from a base of their own, the audit's (ADR 237, its As built): each holds more
 * than a line of the family's, so it isn't one of its members.
 */
const OWN_HEIGHTS = {
  'heading-h': 'a group’s heading: a Title 3 line, and the room above it that sets one group off from the last',
  'combobox-input-h':
    'a picker’s search box: the head of the picker or the palette, ruled off from its list, not a form’s field',
  'quick-bar-h': 'the quick filter’s bar: a tinted strip holding small controls and its words',
  'notice-min-h': 'a view’s notice: a tinted strip holding a line and a small button',
  'settings-row-min-h': 'a Settings row: a label beside a control, with room around it',
  'field-row-min-h': 'a field in a task’s details: a label beside a value or a small control',
  'layout-field-min-h': 'a field of a view’s layout options: a label beside a control',
  'option-row-min-h': 'a property’s option in Settings: a swatch, a name’s field and buttons on one line',
  'preview-row-min-h': 'a row of the view editor’s preview: a task row drawn small',
  'ghost-h': 'the dragged row: a task row drawn small, one line',
};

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
    const css = codeSources(['packages/ui/**/*.{vue,css}', 'apps/app/src/**/*.{vue,css}']).filter(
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
        ...readCode(new URL(`../components/${file}`, import.meta.url)).matchAll(/z-index:\s*var\(--layer-([a-z-]+)\)/g),
      ].map((m) => m[1]);
    expect(layersOf('Toast.vue')).toEqual(['toast']);
    const css = readCode(new URL('../styles/app.css', import.meta.url));
    const layerOfClass = (name: string) =>
      new RegExp(`^\\.${name} \\{[^}]*z-index:\\s*var\\(--layer-([a-z-]+)\\)`, 'm').exec(css)?.[1];
    expect([layerOfClass('modal-overlay'), layerOfClass('modal-dialog')]).toEqual(['overlay', 'dialog']);
    for (const file of ['ConfirmDialog.vue', 'PickerDialog.vue']) {
      const text = readCode(new URL(`../components/${file}`, import.meta.url));
      expect(
        [text.includes('class="modal-overlay"'), /class="[^"]*\bmodal-dialog\b/.test(text), layersOf(file)],
        file,
      ).toEqual([true, true, []]);
    }
  });

  it('[VIEW-15] every view tone has its one class in app.css, and app.css has no other (ADR 132, R-66)', () => {
    const css = readCode(new URL('../styles/app.css', import.meta.url));
    expect([...css.matchAll(/^\.tone-([a-z-]+) \{/gm)].map((m) => m[1]).sort()).toEqual([...VIEW_TONES].sort());
  });

  it('[DATA-12] every option colour is drawn: Settings → Properties has a dot for each, and no other (R-66)', () => {
    const css = readCode(new URL('../components/PropertyOptions.vue', import.meta.url));
    expect([...css.matchAll(/^\.dot\.([a-z]+) \{/gm)].map((m) => m[1]).sort()).toEqual([...OPTION_COLORS].sort());
  });

  it('[UI-01] a shared look is written only in app.css: no component rule repeats one (ADR 132, R-64)', () => {
    // A rule's declarations, comments left out. A shared class is fingerprinted by its declarations when it
    // has three or more; a component rule holding all of them is a copy. Its limit, on purpose: a copy that
    // changed one declaration, or a two-declaration look, passes (a looser match flags every rule that
    // happens to share a colour and a size; the review checklist's "owner" item covers those).
    const rules = (css: string) =>
      [...codeOf('x.css', css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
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

    const app = readCode(new URL('../styles/app.css', import.meta.url));
    const dir = new URL('../components/', import.meta.url);
    const found = readdirSync(dir)
      .filter((f) => f.endsWith('.vue'))
      .flatMap((f) => {
        const text = readCode(new URL(f, dir));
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
        [...codeOf(name, readFileSync(join(dir, name), 'utf8')).matchAll(/@container list \(width < (\d+)px\)/g)].map(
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
    const queries = codeSources(['packages/ui/src/components/**/*.vue']).flatMap((f) =>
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

  it('[UI-04] [UI-94] the header holds its actions beside its title from one width, in the text’s own size (ADR 249)', () => {
    // A container query can't read a CSS variable, so ScreenHeader writes the width; it must be the token's, in `em`
    // (the wrapper's own font size, `--text-body`, which grows with the text size), never `px` or `rem`.
    const header = readCode(new URL('../components/ScreenHeader.vue', import.meta.url));
    const widths = [...header.matchAll(/@container screen-header \(width < ([^)]+)\)/g)].map((m) => m[1]);
    expect(tokens.light['header-beside-w']).toBe('52em');
    expect(widths).toEqual([tokens.light['header-beside-w']]);
  });

  it('[UI-88] what is shown is one reading: the sheet, the iPad’s dialog and `.shown-area` read its two tokens, and only the token adds the two tops (R-303)', () => {
    const app = readCode(new URL('../styles/app.css', import.meta.url));
    expect(tokens.light['shown-top-edge']).toBe('calc(var(--shown-top) + var(--safe-top))');
    expect(tokens.light['shown-h']).toContain('var(--shown-top-edge)');
    const rule = (selector: string) =>
      new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(app)?.[1] ?? '';
    expect(rule("[data-arrangement='phone'] .modal-dialog")).toMatch(/max-height: calc\(var\(--shown-h\)/);
    expect(rule("[data-arrangement='desktop'][data-keyboard] .modal-dialog")).toMatch(
      /top: calc\(var\(--shown-top-edge\)[^;]*;\s*max-height: calc\(var\(--shown-h\)/,
    );
    expect(rule('.shown-area')).toMatch(/top: var\(--shown-top-edge\);[^}]*height: var\(--shown-h\);/); // the sheet's base too (review F2 of f418c92)
    const readers = codeSources(['packages/ui/**/*.{ts,vue,css}', 'apps/app/src/**/*.{ts,vue,css}'])
      .filter((f) => !isTestFile(f.path))
      .flatMap((f) => [...f.content.matchAll(/var\(--shown-top\)/g)].map(() => f.path));
    expect(readers).toEqual(['packages/ui/tokens.css']); // `--shown-top-edge`'s alone
  });

  it('[UI-05] the sidebar gives way below the sidebar, a pane and a list 444px wide: the shell’s width is theirs (D90), as the view editor’s is (D88)', () => {
    // A container query can't read a CSS variable, so the shell writes the sum; it must follow the two tokens.
    const shell = readCode(new URL('../components/AppShell.vue', import.meta.url));
    const widths = [...shell.matchAll(/@container shell \(width < (\d+)px\)/g)].map((m) => Number(m[1]));
    const px = (name: string) => parseFloat(tokens.light[name] ?? 'NaN');
    expect(widths).toEqual([px('sidebar-w') + px('pane-w') + 444]); // 1100px: every iPad upright (D90's amendment)
    // D88: the view editor's side column goes below its filter under the side column and a filter's 560px
    const editor = readCode(new URL('../components/ViewEditor.vue', import.meta.url));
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

  const declared = [
    ...readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8').matchAll(/^\s*--([a-z0-9-]+):\s*([^;]+);/gm),
  ].map((m) => [m[1]!, m[2]!.trim()] as const);
  const roles = (prefix: string) => declared.filter(([name]) => name.startsWith(prefix));

  /** A style's or a height's size in pixels at a text size: the forms ADR 237 allows, and nothing else. */
  function pixelsAt(value: string, size: number): number {
    const grow = size - TEXT_SIZES.default;
    const leading = Number(tokens.light['leading-text']);
    const body = /^round\(var\(--title-size\) \* 1px, 1px\)$/;
    const text = /^(?:max\((\d+)px, )?round\((\d+)px \+ var\(--grow-text\), 1px\)\)?$/;
    const line = /^round\((\d+)px \+ var\(--grow-line\), 1px\)$/;
    if (body.test(value)) return size;
    if (/^\d+px$/.test(value)) return parseFloat(value);
    const t = text.exec(value);
    if (t) return Math.max(Number(t[1] ?? 0), Math.round(Number(t[2]) + grow));
    const l = line.exec(value);
    if (l) return Math.round(Number(l[1]) + grow * leading);
    throw new Error(`not a form ADR 237 allows: ${value}`);
  }

  it('[UI-01] [UI-32] [UI-118] every size and radius role is a step (a field’s on the phone with its floor) (ADR 111, ADR 237)', () => {
    expect(roles('text-').length).toBeGreaterThan(0);
    // [UI-32] the one other form: a style with the phone's floor, `max(<style>, var(--field-text-min))`, on a field's role only
    const floored = /^max\(var\(--type-[a-z0-9-]+\), var\(--field-text-min\)\)$/;
    expect(
      roles('text-').filter(
        ([name, value]) =>
          !/^var\(--type-[a-z0-9-]+\)$/.test(value) && !(name.startsWith('text-field') && floored.test(value)),
      ),
    ).toEqual([]);
    const styles = new Set(roles('type-').map(([name]) => name));
    const named = roles('text-').map(([, value]) => /var\(--(type-[a-z0-9-]+)\)/.exec(value)![1]!);
    expect(named.filter((n) => !styles.has(n))).toEqual([]);
    expect(roles('radius-').length).toBeGreaterThan(0);
    expect(roles('radius-').filter(([, value]) => !/^var\(--round-(\d+|pill)\)$/.test(value))).toEqual([]);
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

  it('[UI-118] [UI-94] seven text styles, each growing point for point with the title, whole pixels, never under 11px, in order at every text size (ADR 237)', () => {
    const order = ['large-title', 'title-1', 'title-2', 'title-3', 'body', 'secondary', 'footnote', 'badge'];
    expect(roles('type-').map(([name]) => name.slice(5))).toEqual(order);
    const style = (name: string) => tokens.light[`type-${name}`]!;
    const at = (size: number) => order.map((name) => pixelsAt(style(name), size));
    const base = at(TEXT_SIZES.default);
    expect(base).toEqual([40, 32, 26, 23, 17, 15, 13, 11]);
    for (let size = TEXT_SIZES.min; size <= TEXT_SIZES.max; size += 1) {
      const px = at(size);
      expect(
        px.every((p) => Number.isInteger(p) && p >= 11),
        `${size}: ${px.join(' ')}`,
      ).toBe(true);
      expect(px, `${size}: in order`).toEqual([...px].sort((a, b) => b - a));
      // point for point: every style but the badge grows by the body's change, wherever it stands above its floor
      px.slice(0, -1).forEach((p, i) =>
        expect(p, `${size}: ${order[i]}`).toBe(Math.max(base[i]! + size - TEXT_SIZES.default, i >= 5 ? 12 : 0)),
      );
    }
  });

  it('[UI-118] a row or a control holding a line grows by the line, and the spacing is on a 4px grid (ADR 237)', () => {
    const grows = declared.filter(([, value]) => value.includes('var(--grow-line)') && !value.startsWith('max('));
    expect(grows.length).toBeGreaterThan(0);
    for (const [name, value] of grows) expect(() => pixelsAt(value, TEXT_SIZES.max), name).not.toThrow();
    const h = (name: string, size: number) => pixelsAt(tokens.light[name]!, size);
    const heights = Object.keys(FAMILY);
    expect(heights.map((n) => h(n, TEXT_SIZES.default))).toEqual([43, 36, 30, 36, 28]);
    expect(heights.map((n) => h(n, TEXT_SIZES.max))).toEqual([52, 45, 39, 45, 37]);
    // decision 6's one family: every height that grows by the line is one of the five, an alias of one (no base of its
    // own), a finger's form of one, or a kind of its own named in ADR 237's As built with its reason (`OWN_HEIGHTS`)
    const growing = declared.filter(([, value]) => value.includes('var(--grow-line)')).map(([name]) => name);
    expect(growing.filter((n) => !(n in FAMILY) && !(n in FINGER_HEIGHTS) && !(n in OWN_HEIGHTS))).toEqual([]);
    expect([...Object.keys(FINGER_HEIGHTS), ...Object.keys(OWN_HEIGHTS)].filter((n) => !growing.includes(n))).toEqual(
      [],
    );
    const spaces = roles('space-').filter(([name]) => name !== 'space-half');
    expect(spaces.length).toBeGreaterThan(0);
    expect(spaces.filter(([, value]) => !/^\d+px$/.test(value) || parseFloat(value) % 4 !== 0)).toEqual([]);
  });

  it('[UI-118] [UI-32] under a finger, a row or a control holding a line is never under 44px, growing by the line above it', () => {
    // the forms, exactly: a finger's least, and the phone's row, each the line's growth above its default
    expect(tokens.light['finger-h']).toBe('max(var(--hit-min), round(var(--hit-min) + var(--grow-line), 1px))');
    expect(tokens.light['row-h-phone']).toBe('max(round(52px + var(--grow-line), 1px), var(--hit-min))');
    const hit = parseFloat(tokens.light['hit-min']!);
    const line = (size: number) => (size - TEXT_SIZES.default) * Number(tokens.light['leading-text']);
    const finger = (size: number) => Math.max(hit, Math.round(hit + line(size)));
    const phoneRow = (size: number) => Math.max(hit, Math.round(52 + line(size)));
    expect([TEXT_SIZES.min, TEXT_SIZES.default, TEXT_SIZES.max].map(finger)).toEqual([44, 44, 53]);
    expect([TEXT_SIZES.min, TEXT_SIZES.default, TEXT_SIZES.max].map(phoneRow)).toEqual([48, 52, 61]);
  });

  it('[UI-01] a scoped style never follows `:global(…)` with more selector: Vue drops the rest, styling the root itself', () => {
    const trailing = (css: string) => [...css.matchAll(/:global\([^)]*\)\s*[^\s{,][^{]*\{/g)].map((m) => m[0]);
    expect(trailing(":global([data-arrangement='phone']) .sidebar {")).toHaveLength(1);
    expect(trailing(':global(.dragging) {\n  cursor: grabbing;\n}')).toEqual([]);
    const css = codeSources(['packages/ui/**/*.{vue,css}', 'apps/app/src/**/*.{vue,css}']).filter(
      (f) => !isTestFile(f.path),
    );
    expect(css.flatMap((f) => trailing(f.content).map((m) => `${f.path}: ${m}`))).toEqual([]);
  });

  it('[UI-94] the text size the stories draw at is core’s default, and the styles are drawn at it (ADR 184, ADR 237)', () => {
    expect([tokens.light['title-size'], tokens.light['grow-text'], tokens.light['text-body']]).toEqual([
      String(TEXT_SIZES.default),
      `calc((var(--title-size) - ${TEXT_SIZES.default}) * 1px)`,
      'var(--type-body)',
    ]);
    // a line's growth is the text's times its height, so the default is written twice (the size and its change), not three times
    expect(tokens.light['grow-line']).toBe('calc(var(--grow-text) * var(--leading-text))');
    // the icons were drawn at the default title: they scale from it, so they look as drawn until the size is changed
    expect(tokens.light['icon-scale']).toBe(`calc(var(--title-size) / ${TEXT_SIZES.default})`);
  });

  it('[UI-94] a component draws no SVG at a number of pixels: its size comes from the tokens in CSS, growing with the text', () => {
    const fixed = (text: string) =>
      [...text.matchAll(/<svg\b[^>]*>/g)].map((m) => m[0]).filter((tag) => /\s:?(?:width|height)="\d/.test(tag));
    expect(fixed('<svg class="countdown" width="16" height="16" viewBox="0 0 16 16">')).toHaveLength(1);
    expect(fixed('<svg\n  class="x"\n  height="16"\n>')).toHaveLength(1);
    expect(fixed('<svg class="countdown" viewBox="0 0 16 16" aria-hidden="true">')).toEqual([]);
    expect(fixed('<svg :viewBox="`0 0 ${qr.size} ${qr.size}`"><rect :width="qr.size" /></svg>')).toEqual([]);
    const components = codeSources(['packages/ui/src/components/**/*.vue', 'apps/app/src/**/*.vue']);
    expect(components.flatMap((f) => fixed(f.content).map((tag) => `${f.path}: ${tag}`))).toEqual([]);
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
