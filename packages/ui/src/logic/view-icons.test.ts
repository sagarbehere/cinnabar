import { readFileSync } from 'node:fs';
import { codeOf } from '../../../../scripts/lib/comments';
import { describe, expect, it } from 'vitest';
import { BUILTIN_VIEWS } from '@cinnabar/core';
import { VIEW_ICONS, viewIcon } from './icons';

// [VIEW-01] ADR 228: the icons a view may have, one set that the picker offers and `viewIcon` draws.

const ICON_VUE = codeOf('Icon.vue', readFileSync(new URL('../components/Icon.vue', import.meta.url), 'utf8'));
/** `Icon.vue`'s map, name → component, as written (`name: Component,` or `'a-name': Component,`). */
const drawings = new Map(
  [
    ...ICON_VUE.slice(ICON_VUE.indexOf('const ICONS = {'), ICON_VUE.indexOf('} as const')).matchAll(
      /^\s+'?([\w-]+)'?: (\w+),/gm,
    ),
  ].map((m) => [m[1] ?? '', m[2] ?? '']),
);
/** The components `Icon.vue` imports from Lucide. */
const lucide = new Set(
  ICON_VUE.slice(ICON_VUE.indexOf('import {'), ICON_VUE.indexOf("} from '@lucide/vue'"))
    .split(/[\s,{]+/)
    .filter((w) => /^[A-Z]/.test(w)),
);

describe('a view’s icon (ADR 228)', () => {
  it('[VIEW-01] decision 7: every icon offered is drawn by a Lucide outline component in Icon.vue’s map, one style with the rest', () => {
    expect(drawings.size).toBeGreaterThan(30); // the map was read
    for (const { name } of VIEW_ICONS) expect(drawings.get(name)).toBeDefined();
    // every drawing in the map, the offered ones among them, is one of Lucide's, imported from the one set
    expect([...drawings.values()].filter((component) => !lucide.has(component))).toEqual([]);
    expect(
      [...ICON_VUE.matchAll(/from '([^']+)'/g)]
        .map((m) => m[1] ?? '')
        .filter((from) => from !== 'vue' && !from.startsWith('.')),
    ).toEqual(['@lucide/vue']);
  });

  it('[VIEW-01] each icon is offered once, under a name of its own', () => {
    expect(new Set(VIEW_ICONS.map((i) => i.name)).size).toBe(VIEW_ICONS.length);
    expect(new Set(VIEW_ICONS.map((i) => i.label.toLowerCase())).size).toBe(VIEW_ICONS.length);
  });

  it('[VIEW-01] [VIEW-05] the built-in views’ and Pin as view’s icons are offered and drawn as stored', () => {
    for (const seed of BUILTIN_VIEWS) expect(viewIcon(seed.icon)).toBe(seed.icon);
    expect(viewIcon('project')).toBe('project');
  });

  it('[VIEW-01] no icon, or one this build doesn’t draw (a newer build’s), shows the filter icon', () => {
    expect(viewIcon(null)).toBe('filter');
    expect(viewIcon('rocket')).toBe('filter');
    expect(viewIcon('tick')).toBe('filter'); // drawn by the app, but not a view's icon
  });
});
