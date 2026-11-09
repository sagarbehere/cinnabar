import { describe, expect, it } from 'vitest';
import { fakeTimers, shownPage } from '../testing';
import { createMinute } from './minute';

describe('the minute (ADR 200 decision 13)', () => {
  it('[UI-100] moves at each minute’s start while shown; hidden it waits, and shown again it moves at once', () => {
    const timers = fakeTimers();
    const life = shownPage();
    let now = Date.parse('2026-09-27T07:30:40.000Z');
    const { minute } = createMinute({ timers, life, now: () => now });
    const step = (ms: number) => ((now += ms), timers.advance(ms));
    const at = (iso: string) => Date.parse(iso);
    expect(minute.value).toBe(at('2026-09-27T07:30:00.000Z'));
    step(19_999);
    expect(minute.value).toBe(at('2026-09-27T07:30:00.000Z'));
    step(1);
    expect(minute.value).toBe(at('2026-09-27T07:31:00.000Z'));
    step(60_000);
    expect(minute.value).toBe(at('2026-09-27T07:32:00.000Z'));
    life.hide();
    step(5 * 60_000);
    expect(minute.value).toBe(at('2026-09-27T07:32:00.000Z'));
    life.show();
    expect(minute.value).toBe(at('2026-09-27T07:37:00.000Z'));
  });
});
