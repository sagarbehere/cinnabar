import { describe, expect, it } from 'vitest';
import { updatedByText } from './updated-by';

describe('who changed a task last ([UI-05])', () => {
  it('[UI-05] [DATA-09] names the device, Hermes by name, and a repair as fixed automatically (ADR 087)', () => {
    expect(updatedByText('mac-studio')).toBe('updated by mac-studio');
    expect(updatedByText('hermes')).toBe('updated by Hermes');
    expect(updatedByText('repair')).toBe('fixed automatically');
  });
});
