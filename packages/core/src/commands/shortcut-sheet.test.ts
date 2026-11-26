import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from './defaults';
import { SCOPED_KEYMAPS } from './keymaps';
import { commandTitle, formatKeys } from './registry';
import { SHEET_GROUPS, shortcutSheet } from './shortcut-sheet';
import { NOTHING_LOADED } from '../property-for-p';
import type { PBinding } from '../settings';
import { fixtureDefs } from '../testing';

const loaded = (pBinding?: PBinding) => ({ properties: fixtureDefs(), pBinding });

describe('Help → Keyboard shortcuts', () => {
  const registry = createDefaultRegistry();
  const sheet = shortcutSheet(registry, 'mac', loaded());

  it('[UI-60] groups, in order: the commands’ and every scope’s (ADR 102 decision 6, P4)', () => {
    expect(sheet.map((g) => g.heading)).toEqual([
      'Anywhere',
      'Views',
      'Moving around',
      'Creating',
      'Changing tasks',
      'Editing a task in its row',
      'In the view editor',
      'In a date picker',
      'Choosing chips',
      'In a list to pick from (pickers, the palette)',
      'In a question',
      'Setting up sync',
      'In a text box (a title, a property, a name)',
      'In the text size panel',
      'In the repeat builder',
      'In Help → Diagnostics (the iPhone and the iPad)',
      'In the Trash',
    ]);
  });

  it('[UI-60] [CMD-07] leaves P out while no property is there for it (ADR 108)', () => {
    const keys = (props: Parameters<typeof shortcutSheet>[2]) =>
      shortcutSheet(registry, 'mac', props).flatMap((g) => g.rows.flatMap((r) => r.keys));
    expect(keys(loaded())).toContain('P');
    expect(keys(NOTHING_LOADED)).not.toContain('P');
    expect(keys(loaded(''))).not.toContain('P'); // [PROP-23] unbound
  });

  it('[CMD-07] [PROP-23] P’s row is named after the property it sets (ADR 108)', () => {
    const rowOfP = (l: Parameters<typeof shortcutSheet>[2]) =>
      shortcutSheet(registry, 'mac', l)
        .flatMap((g) => g.rows)
        .find((r) => r.keys.includes('P'));
    expect(rowOfP(loaded())?.label).toBe('Priority');
    const energy = fixtureDefs().find((p) => p.key === 'energy')!;
    expect(rowOfP(loaded(energy.id))?.label).toBe(energy.name);
  });

  it('[UI-60] lists every key of every command', () => {
    const shown = sheet.flatMap((g) => g.rows.flatMap((r) => r.keys));
    for (const c of registry.all()) {
      for (const k of c.keys ?? []) {
        if (c.id.startsWith('view.jump.')) continue; // one row: ⌘1 … ⌘9
        expect(shown, `${commandTitle(c, loaded())} ${k.keys}`).toContain(formatKeys(k.keys, 'mac'));
      }
    }
    expect(sheet.find((g) => g.heading === 'Anywhere')?.rows).toContainEqual({
      label: 'Jump to pinned view 1–9',
      keys: ['⌘1 … ⌘9'],
    });
  });

  it('[UI-60] places every declared keymap once, and lists each of its keys in the row with its words', () => {
    const places = SHEET_GROUPS.flatMap(([, p]) => p);
    for (const [name, keymap] of Object.entries(SCOPED_KEYMAPS)) {
      expect(
        places.filter((p) => p === keymap),
        name,
      ).toHaveLength(1);
      const heading = SHEET_GROUPS.find(([, p]) => p.includes(keymap))![0];
      const rows = sheet.find((g) => g.heading === heading)!.rows;
      for (const k of Object.values(keymap)) {
        const row = rows.filter((r) => r.label === k.title);
        expect(row, `${name}: ${k.title}`).toHaveLength(1);
        for (const key of k.keys) expect(row[0]!.keys, `${name}: ${k.title}`).toContain(formatKeys(key, 'mac'));
      }
    }
  });

  it('[UI-60] keys with the same words share a row; the Settings lists move with the selection’s keys', () => {
    const editing = sheet.find((g) => g.heading === 'Editing a task in its row')!.rows;
    expect(editing).toContainEqual({ label: 'Next · previous field', keys: ['→', '←'] });
    const moving = sheet.find((g) => g.heading === 'Moving around')!.rows;
    expect(moving).toContainEqual({
      label: 'In Settings → Views, Tags and Properties: next · previous',
      keys: ['↓', 'J', '↑', 'K'],
    });
    const textBox = sheet.find((g) => g.heading.startsWith('In a text box'))!.rows;
    expect(textBox.filter((r) => r.label === 'Keep what was typed')).toEqual([
      { label: 'Keep what was typed', keys: ['⏎'] },
    ]);
  });

  it('[UI-60] keys are written for the platform', () => {
    const other = shortcutSheet(registry, 'other', loaded());
    expect(other[0]?.rows[0]).toEqual({ label: 'Command palette / quick find', keys: ['Ctrl+K'] });
    expect(other.find((g) => g.heading === 'In the view editor')?.rows[0]).toEqual({
      label: 'Save the view',
      keys: ['Ctrl+Enter'],
    });
  });
});
