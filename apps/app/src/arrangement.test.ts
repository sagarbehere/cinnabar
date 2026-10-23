import { describe, expect, it } from 'vitest';
import { phoneQuery } from './arrangement';

describe('the phone’s arrangement (ADR 172 decision 1)', () => {
  it('[UI-24] narrower than --phone-max-width, or shorter than --phone-max-height with a coarse pointer (a phone turned sideways)', () => {
    const tokens: Record<string, string> = { '--phone-max-width': '600px', '--phone-max-height': '500px' };
    expect(phoneQuery((name) => tokens[name] ?? '')).toBe('(width < 600px) or ((height < 500px) and (pointer: coarse))');
  });
});
