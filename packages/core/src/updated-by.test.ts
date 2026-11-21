import { describe, expect, it } from 'vitest';
import { taskFooterText, updatedByText } from './updated-by';

describe('who changed a task last ([UI-05])', () => {
  it('[UI-05] [DATA-09] names the device, Hermes by name, and a repair as fixed automatically (ADR 087)', () => {
    expect(updatedByText('mac-studio')).toBe('updated by mac-studio');
    expect(updatedByText('hermes')).toBe('updated by Hermes');
    expect(updatedByText('repair')).toBe('fixed automatically');
  });

  it('[UI-05] the footer: when it was created, and who changed it last how long ago', () => {
    expect(taskFooterText({ created: '27 Sep', updatedBy: 'hermes', updatedAgo: '2h ago' })).toBe(
      'Created 27 Sep · updated by Hermes 2h ago',
    );
    expect(taskFooterText({ created: '27 Sep', updatedBy: 'repair', updatedAgo: '2 min ago' })).toBe(
      'Created 27 Sep · fixed automatically 2 min ago',
    );
  });
});
