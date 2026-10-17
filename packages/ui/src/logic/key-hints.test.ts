import { describe, expect, it } from 'vitest';
import { keyOfFor, withKey } from './key-hints';

describe('key hints', () => {
  it('[UI-61] a tooltip is "Name (key)", or just the name when the command has no key (ADR 101)', () => {
    expect(withKey('Delete task', '⌫')).toBe('Delete task (⌫)');
    expect(withKey('View options', undefined)).toBe('View options');
  });

  it('[UI-61] [CMD-07] a written-out key is shown as the platform shows it; a command id asks the registry (R-67)', () => {
    const keyOf = keyOfFor((id) => (id === 'task.delete' ? '⌫' : undefined), 'mac');
    expect([keyOf('keys:Mod+Enter'), keyOf('task.delete'), keyOf('view.edit')]).toEqual(['⌘⏎', '⌫', undefined]);
    expect(keyOfFor(() => undefined, 'other')('keys:Mod+Enter')).toBe('Ctrl+Enter');
  });
});
