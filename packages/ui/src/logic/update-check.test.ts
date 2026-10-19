import { describe, expect, it } from 'vitest';
import { UPDATE_CHECK_MS } from './timing';
import { lookAgainWhenShown } from './update-check';

describe('looking for a new version again (ADR 147 decision 5)', () => {
  it('[UI-81] when the window is shown again, at most once an hour from the last look; never while hidden', () => {
    let now = 0;
    let shown = true;
    const looks: number[] = [];
    const onVisibility = lookAgainWhenShown({ now: () => now, shown: () => shown, look: () => void looks.push(now) });
    now = UPDATE_CHECK_MS - 1;
    onVisibility();
    expect(looks).toEqual([]); // registering looked under an hour ago
    now = UPDATE_CHECK_MS;
    shown = false;
    onVisibility();
    expect(looks).toEqual([]); // hidden: no look
    shown = true;
    onVisibility();
    onVisibility();
    expect(looks).toEqual([UPDATE_CHECK_MS]); // shown, an hour on: one look, and the hour starts again
    now = 2 * UPDATE_CHECK_MS;
    onVisibility();
    expect(looks).toEqual([UPDATE_CHECK_MS, 2 * UPDATE_CHECK_MS]);
  });
});
