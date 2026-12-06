import { describe, expect, it } from 'vitest';
import { agentLabel } from './device';
import { taskFooterText, updatedByText } from './updated-by';

describe('who changed a task last ([UI-05])', () => {
  it('[UI-05] [DATA-09] [AGENT-06] names the device, an agent marked as one, and a repair as fixed automatically (ADR 087)', () => {
    expect(updatedByText('mac-studio')).toBe('updated by mac-studio');
    expect(updatedByText(agentLabel('Hermes'))).toBe('updated by agent Hermes');
    expect(updatedByText(agentLabel('Claude (Mac)'))).toBe('updated by agent Claude (Mac)');
    expect(updatedByText(agentLabel(''))).toBe('updated by an agent'); // synced text, read whatever it holds
    expect(updatedByText('Hermes')).toBe('updated by Hermes'); // a device of that name is a device
    expect(updatedByText('repair')).toBe('fixed automatically');
  });

  it('[UI-05] the footer: when it was created, and who changed it last how long ago', () => {
    expect(taskFooterText({ created: '27 Sep', updatedBy: agentLabel('Hermes'), updatedAgo: '2h ago' })).toBe(
      'Created 27 Sep · updated by agent Hermes 2h ago',
    );
    expect(taskFooterText({ created: '27 Sep', updatedBy: 'repair', updatedAgo: '2 min ago' })).toBe(
      'Created 27 Sep · fixed automatically 2 min ago',
    );
  });
});
