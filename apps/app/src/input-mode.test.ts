// [UI-86] ADR 173 decision 7: the window's last input, its one listener; ADR 233: when the person last acted.
import { describe, expect, it } from 'vitest';
import { windowKeyGlyphs } from './input-mode';

/** A window whose events the test fires by name. */
function fakeWindow() {
  const listeners: { type: string; listener: (e: unknown) => void }[] = [];
  return {
    win: {
      matchMedia: () => ({ matches: true }),
      addEventListener: (type: string, listener: (e: unknown) => void) => void listeners.push({ type, listener }),
    } as unknown as Pick<Window, 'matchMedia' | 'addEventListener'>,
    fire: (type: string, e: unknown = {}) => listeners.filter((l) => l.type === type).forEach((l) => l.listener(e)),
  };
}

describe('the window’s last input', () => {
  it('[UI-113] ADR 233: a key, a tap or click, typing and pasting each mark when the person last acted; nothing before', () => {
    const events: [string, unknown][] = [
      ['keydown', { key: 'a', target: null }],
      ['pointerdown', { pointerType: 'touch' }],
      ['input', {}],
      ['paste', {}],
    ];
    for (const [type, e] of events) {
      const w = fakeWindow();
      const glyphs = windowKeyGlyphs(w.win);
      expect(glyphs.lastInput()).toBeNull();
      w.fire(type, e);
      expect(glyphs.lastInput(), type).not.toBeNull();
    }
  });
});
