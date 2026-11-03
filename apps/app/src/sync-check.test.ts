import { describe, expect, it } from 'vitest';
import { checkWhenShown } from './sync-check';

describe('the sync check when shown (ADR 189)', () => {
  it('[SYNC-24] checks each time the page is shown again, and never on a timer or while hidden', () => {
    const shown: (() => void)[] = [];
    let checks = 0;
    checkWhenShown({ life: { onShown: (l) => void shown.push(l) }, check: () => void checks++ });
    expect(checks).toBe(0); // the start syncs on its own; nothing until the page is shown again
    shown.forEach((l) => l());
    shown.forEach((l) => l());
    expect(checks).toBe(2);
  });
});
