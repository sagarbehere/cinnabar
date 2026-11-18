import { describe, expect, it } from 'vitest';
import { takeSwitchTap } from './switch-state';

describe('a switch shows what the app holds (the owner’s iPad, 2026-11-18)', () => {
  it('[UI-106] a tap asks for the other state, and the switch stays as the app holds it until the app’s value changes', () => {
    const off = { checked: true }; // the checkbox has drawn its own tick: the tap on an off switch
    expect(takeSwitchTap(off, false)).toBe(true); // asks to turn it on
    expect(off.checked).toBe(false); // still off: an action refused (iOS's Don't Allow) leaves it so
    const on = { checked: false };
    expect(takeSwitchTap(on, true)).toBe(false);
    expect(on.checked).toBe(true);
  });
});
