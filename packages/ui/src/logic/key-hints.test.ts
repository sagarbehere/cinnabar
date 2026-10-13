import { describe, expect, it } from 'vitest';
import { withKey } from './key-hints';

describe('key hints', () => {
  it('[UI-61] a tooltip is "Name (key)", or just the name when the command has no key (ADR 101)', () => {
    expect(withKey('Delete task', '⌫')).toBe('Delete task (⌫)');
    expect(withKey('View options', undefined)).toBe('View options');
  });
});
