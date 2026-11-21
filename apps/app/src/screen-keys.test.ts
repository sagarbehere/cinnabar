import { describe, expect, it } from 'vitest';
import type { CommandContext } from '@cinnabar/core';
import { judgedAtTurn, listFirst, screenTakes, takesKeyOn } from './screen-keys';

const onList = {};
const stays = { screen: 'stays' as const };
const goes = { screen: 'goes' as const };

describe('[CMD-51] which commands a screen’s keys reach (ADR 102 decision 3)', () => {
  it('[CMD-51] the list takes every command', () => {
    expect([onList, stays, goes].map(screenTakes('list', 'N'))).toEqual([true, true, true]);
  });

  it('[CMD-51] [CMD-32] the Trash, Help and Settings take those that act where they are run or go elsewhere', () => {
    for (const screen of ['trash', 'help', 'settings'] as const)
      expect([onList, stays, goes].map(screenTakes(screen, 'Mod+K')), screen).toEqual([false, true, true]);
  });

  it('[CMD-51] [UI-67] the view editor takes only those that go elsewhere', () => {
    expect([onList, stays, goes].map(screenTakes('editor', 'Mod+1'))).toEqual([false, false, true]);
  });

  it('[CMD-28] Esc reaches every screen', () => {
    expect([onList, stays, goes].map(screenTakes('editor', 'Escape'))).toEqual([true, true, true]);
  });

  it('[CMD-47] a key is judged at its turn where earlier keys change what it acts on: the task list and the Trash', () => {
    expect((['list', 'trash', 'help', 'settings', 'editor'] as const).map(judgedAtTurn)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it('[CMD-51] [CMD-47] at its press, a key on the list is the screen’s if bound at all; on Help, only if a command runs it now', () => {
    const asked: string[] = [];
    const registry = {
      isBound: () => (asked.push('bound'), true),
      commandForKeys: () => (asked.push('runs now'), undefined),
    };
    const ctx = () => ({}) as CommandContext;
    expect(takesKeyOn(registry, 'list', 'Space', ctx)).toBe(true); // a queued ↓ may select the row Space opens
    expect(takesKeyOn(registry, 'help', 'ArrowDown', ctx)).toBe(false); // left to the page: it scrolls
    expect(asked).toEqual(['bound', 'runs now']);
  });

  it('[UI-83] [CMD-51] on the phone’s views screen, a key is judged by what runs now, as on Help, of every command (R-253)', () => {
    expect([onList, stays, goes].map(screenTakes('views', 'N'))).toEqual([true, true, true]); // what its conditions allow
    expect(judgedAtTurn('views')).toBe(false);
  });

  it('[CMD-51] [CMD-32] what is for the list closes the Trash, Help or Settings first; Settings’ own panels act in place; the editor asks instead', () => {
    expect(listFirst('trash', onList, 'control')).toBe(true);
    expect(listFirst('help', goes, 'key')).toBe(true);
    expect(listFirst('help', stays, 'palette')).toBe(false);
    expect(listFirst('settings', goes, 'key')).toBe(true); // ⌘3 on Settings
    expect(listFirst('settings', undefined, 'palette')).toBe(true); // a view or a task picked
    expect(listFirst('settings', onList, 'control')).toBe(false); // deleting a tag from its panel
    expect(listFirst('settings', undefined, 'sidebar')).toBe(true); // a sidebar view ([UI-67])
    expect(listFirst('editor', onList, 'palette')).toBe(false);
    expect(listFirst('list', onList, 'key')).toBe(false);
  });
});
