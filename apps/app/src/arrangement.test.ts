import { describe, expect, it } from 'vitest';
import { hazedTop, markHazedTop, markRoot, phoneQuery, windowArrangement, windowPointer } from './arrangement';

describe('the phone’s arrangement (ADR 172 decision 1)', () => {
  it('[UI-24] narrower than --phone-max-width, or shorter than --phone-max-height with a coarse pointer (a phone turned sideways)', () => {
    const tokens: Record<string, string> = { '--phone-max-width': '600px', '--phone-max-height': '500px' };
    expect(phoneQuery((name) => tokens[name] ?? '')).toBe(
      '(width < 600px) or ((height < 500px) and (pointer: coarse))',
    );
  });

  it('[UI-24] the root is marked with the arrangement, so the tokens take the phone’s sizes there', () => {
    const marked: string[] = [];
    const root = { setAttribute: (name: string, value: string) => void marked.push(`${name}=${value}`) };
    markRoot(root, true);
    markRoot(root, false);
    expect(marked).toEqual(['data-arrangement=phone', 'data-arrangement=desktop']);
  });

  it('[UI-32] [UI-66] the root is marked with the main pointer too, and follows it: a finger’s sizes in either arrangement (OQ-27), and `finger` with it (B-78)', () => {
    const changes = new Map<string, ((e: { matches: boolean }) => void)[]>();
    const win = {
      getComputedStyle: () => ({
        getPropertyValue: (name: string) =>
          ({ '--phone-max-width': '600px', '--phone-max-height': '500px' })[name] ?? '',
      }),
      matchMedia: (query: string) => ({
        matches: query === '(pointer: coarse)',
        addEventListener: (_: string, l: (e: { matches: boolean }) => void) => {
          const listeners = changes.get(query) ?? [];
          listeners.push(l);
          changes.set(query, listeners);
        },
      }),
    };
    const marks = new Map<string, string>();
    const root = { setAttribute: (name: string, value: string) => void marks.set(name, value) } as never;
    windowArrangement(win as never, root);
    const pointer = windowPointer(win as never, root);
    expect(Object.fromEntries(marks)).toEqual({ 'data-arrangement': 'desktop', 'data-pointer': 'coarse' }); // an iPad, wide
    expect(pointer.finger()).toBe(true);
    const followed: boolean[] = [];
    pointer.follow((finger) => followed.push(finger)); // R-316: the store follows it
    changes.get('(pointer: coarse)')!.forEach((l) => l({ matches: false })); // a trackpad attached
    expect(marks.get('data-pointer')).toBe('fine');
    expect([pointer.finger(), followed]).toEqual([false, [false]]);
  });

  it('[UI-88] an iPhone’s installed app, in any browser, is marked for the room under its top inset; a tab, an iPad, a Mac aren’t (the iPhone check’s L1)', () => {
    expect(hazedTop('iPhone', { installed: true })).toBe(true);
    expect([
      hazedTop('iPhone', { installed: false }),
      hazedTop('iPad', { installed: true }),
      hazedTop('Mac', { installed: true }),
      hazedTop('Android', { installed: true }),
    ]).toEqual([false, false, false, false]);
    const marks: string[] = [];
    const root = {
      toggleAttribute: (name: string, on?: boolean) => (marks.push(`${name}=${String(on)}`), on === true),
    };
    markHazedTop(root, true);
    markHazedTop(root, false);
    expect(marks).toEqual(['data-hazed-top=true', 'data-hazed-top=false']);
  });
});
