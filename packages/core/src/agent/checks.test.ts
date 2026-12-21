import { describe, expect, it } from 'vitest';
import { isRefusal, refused } from './checks';

describe('[AGENT-27] a step’s refusal', () => {
  it('[AGENT-27] is told by its own tag, never by a `kind` being there: a result with a kind of its own is no refusal', () => {
    expect(isRefusal(refused('input', 'Give update_view a field to set.'))).toBe(true);
    expect([{ kind: 'completed' }, { title: 'Plan trip' }, null, 'refused'].map(isRefusal)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });
});
