import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from './defaults';
import { formatKeys } from './registry';
import { shortcutSheet } from './shortcut-sheet';

describe('Help → Keyboard shortcuts', () => {
  it('[UI-60] lists every key of every command, grouped, plus the entry row’s keys', () => {
    const registry = createDefaultRegistry();
    const sheet = shortcutSheet(registry, 'mac');
    expect(sheet.map((g) => g.heading)).toEqual(['Anywhere', 'Views', 'Moving around', 'Creating', 'Changing tasks', 'In the Trash']);
    const shown = sheet.flatMap((g) => g.rows.flatMap((r) => r.keys));
    for (const c of registry.all()) {
      for (const k of c.keys ?? []) {
        const key = formatKeys(k.keys, 'mac');
        if (c.id.startsWith('view.jump.')) continue; // one row: ⌘1 … ⌘9
        expect(shown, `${c.title} ${key}`).toContain(key);
      }
    }
    expect(sheet.find((g) => g.heading === 'Anywhere')?.rows).toContainEqual({ label: 'Jump to pinned view 1–9', keys: ['⌘1 … ⌘9'] });
    const creating = sheet.find((g) => g.heading === 'Creating')?.rows.map((r) => r.label) ?? [];
    expect(creating).toContain('In the entry row: add it and start another');
    expect(creating).toContain('In the entry row: choose a field · a tag'); // [CMD-43]
  });

  it('[UI-60] keys are written for the platform', () => {
    const sheet = shortcutSheet(createDefaultRegistry(), 'other');
    expect(sheet[0]?.rows[0]).toEqual({ label: 'Command palette / quick find', keys: ['Ctrl+K'] });
  });
});
