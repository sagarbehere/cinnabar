// Test support for ui's tests and stories (not exported from index.ts; test code, ADR 123).
import { dayStartIn } from '@cinnabar/core';
import { asPropId, asPropKey, type CompileContext } from '@cinnabar/filter';
import { FIXTURE_TODAY, fixtureOptionId } from '@cinnabar/filter/testing';

/** A view editor's compile context: Priority (P1–P3) and Estimate, on the fixture's day, in UTC (R-100: one for the tests and the story). */
export const EDITOR_CONTEXT: CompileContext = {
  properties: [
    { id: asPropId('p'), key: asPropKey('priority'), type: 'select', options: ['P1', 'P2', 'P3'].map((l) => ({ id: fixtureOptionId(l), label: l })) },
    { id: asPropId('e'), key: asPropKey('estimate'), type: 'duration' },
  ],
  today: FIXTURE_TODAY,
  weekStart: 1,
  dayStart: (d) => dayStartIn(d, 'UTC'),
};

// WCAG 2 contrast ratio between two sRGB hex colors ([UI-33]): the design tests check tokens.css with it.
const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((x) => x + x).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Reads the custom properties of `:root` and `[data-theme='dark']` from tokens.css. */
export function readThemes(css: string): { light: Record<string, string>; dark: Record<string, string> } {
  const block = (selector: RegExp) => {
    const m = selector.exec(css);
    const vars: Record<string, string> = {};
    for (const [, name, value] of (m?.[1] ?? '').matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[name as string] = (value as string).trim();
    return vars;
  };
  const light = block(/:root\s*\{([^}]*)\}/);
  return { light, dark: { ...light, ...block(/\[data-theme='dark'\]\s*\{([^}]*)\}/) } };
}

// Timers a test advances by hand (`Timers` in logic/timing.ts).
/** Fake timers: `advance(ms)` runs what is due. */
export function fakeTimers() {
  let now = 0;
  let next = 1;
  const due = new Map<number, { at: number; fn: () => void }>();
  return {
    set: (fn: () => void, ms: number) => (due.set(next, { at: now + ms, fn }), next++),
    clear: (h: unknown) => void due.delete(h as number),
    advance(ms: number) {
      now += ms;
      for (const [h, t] of [...due]) {
        if (t.at > now) continue;
        due.delete(h);
        t.fn();
      }
    },
  };
}
