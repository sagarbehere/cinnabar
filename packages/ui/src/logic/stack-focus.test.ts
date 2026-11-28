import { describe, expect, it } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { useStackFocus } from './stack-focus';

const STACK = ['pages', 'page', 'subpage'] as const;
type Screen = (typeof STACK)[number];

/** A stack whose top the test moves, recording where the focus went; `field`: a text field has the focus once drawn. */
function stack(field = false) {
  const screen = ref<Screen | null>('pages');
  const went: string[] = [];
  effectScope().run(() =>
    useStackFocus({
      screen: () => screen.value,
      under: (s) => STACK.indexOf(s),
      deeper: () => went.push('‹'),
      back: (now) => went.push(`back to ${now}`),
      focused: () => (field ? ({ tagName: 'INPUT' } as Element) : null),
    }),
  );
  const show = async (s: Screen | null) => {
    screen.value = s;
    await nextTick();
    await nextTick();
  };
  return { show, went };
}

describe('a stack screen coming up on the phone takes the focus', () => {
  it('[UI-87] deeper: its "‹"; back: what the screen under showed; the desktop (no stack) and the same screen: nothing', async () => {
    const s = stack();
    await s.show('page');
    await s.show('subpage');
    await s.show('page');
    await s.show('pages');
    await s.show(null);
    await s.show('page');
    expect(s.went).toEqual(['‹', '‹', 'back to page', 'back to pages']);
  });

  it('[UI-87] a text field with the focus once the screen is drawn keeps it: the screen came up for it', async () => {
    const s = stack(true);
    await s.show('page');
    await s.show('pages');
    expect(s.went).toEqual([]);
  });
});
