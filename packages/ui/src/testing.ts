// Test support for ui's tests and stories (not exported from index.ts; test code, ADR 123).
import { filterTime, zonedClock } from '@cinnabar/core';
import type { CompileContext } from '@cinnabar/filter';
import { FIXTURE_FILTER_PROPERTIES, FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { qrModules } from './logic/qr';
import type { Picture } from './logic/qr-scan';

/** A view editor's compile context: the fixture's properties (R-338), on the fixture's day at 09:00, in UTC (R-100: one for the tests and the stories). */
export const EDITOR_CONTEXT: CompileContext = {
  properties: FIXTURE_FILTER_PROPERTIES,
  weekStart: 1,
  ...filterTime(zonedClock('UTC', () => `${FIXTURE_TODAY}T09:00:00.000Z`)),
};

// WCAG 2 contrast ratio between two sRGB hex colors ([UI-33]): the design tests check tokens.css with it.
const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

export function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((x) => x + x).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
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

/** A page the test shows and hides (`ShownLife`), shown to start with. */
export function shownPage(shown = true) {
  const listeners = { shown: [] as (() => void)[], hidden: [] as (() => void)[] };
  return {
    shown: () => shown,
    onShown: (l: () => void) => void listeners.shown.push(l),
    onHidden: (l: () => void) => void listeners.hidden.push(l),
    show: () => ((shown = true), listeners.shown.forEach((l) => l())),
    hide: () => ((shown = false), listeners.hidden.forEach((l) => l())),
  };
}

/**
 * [UI-80] ADR 171: the app's code for `text` as a camera would see it: dark modules on a light ground, `scale` pixels each,
 * alone (the code's own size) or at `at` on a light picture `size` wide and high (as on another device's screen).
 */
export function codePicture(
  text: string,
  o: { scale?: number; size?: { width: number; height: number }; at?: { x: number; y: number } } = {},
): Picture {
  const { dark } = qrModules(text);
  const scale = o.scale ?? 4;
  const side = dark.length * scale;
  const { width, height } = o.size ?? { width: side, height: side };
  const { x: left, y: top } = o.at ?? { x: 0, y: 0 };
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      if (dark[Math.floor(y / scale)]![Math.floor(x / scale)])
        data.set([0, 0, 0, 255], ((y + top) * width + x + left) * 4);
    }
  }
  return { data, width, height };
}
