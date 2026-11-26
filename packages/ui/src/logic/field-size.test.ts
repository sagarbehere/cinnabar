import { describe, expect, it } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { fieldSize } from './field-size';

/** A field drawn `scrollHeight` tall for its text, its mirror `scrollWidth` wide; what the size heard and set. */
function field(o: { editing?: boolean; wraps?: boolean; drawn?: boolean }) {
  const el = { style: { height: '' }, scrollHeight: 40, scrollTop: 0 };
  const mirror = { scrollWidth: 120 };
  const text = ref('Call mum');
  const scrollTop = ref(0);
  const heard: string[] = [];
  let widthChanged = () => {};
  const fonts = new EventTarget();
  const scope = effectScope();
  const size = scope.run(() =>
    fieldSize(
      {
        input: ref(((o.drawn ?? true) ? el : null) as unknown as HTMLTextAreaElement),
        mirror: ref(mirror as HTMLElement),
        text: () => text.value,
        editing: o.editing ?? false,
        wraps: o.wraps ?? false,
        scrollTop,
      },
      {
        watchWidth: (changed) => (
          (widthChanged = changed),
          {
            observe: () => void heard.push('observe'),
            disconnect: () => void heard.push('disconnect'),
          }
        ),
        fonts,
      },
    ),
  )!;
  return {
    el,
    mirror,
    text,
    scrollTop,
    heard,
    fonts,
    size,
    widthChanged: () => widthChanged(),
    stop: () => scope.stop(),
  };
}

describe('the entry field’s size', () => {
  it('[UI-70] in the row editor, the text’s width as drawn (with room for the caret), measured when drawn and as the text changes', async () => {
    const f = field({ editing: true });
    expect(f.size.textWidth.value).toBeNull();
    f.size.drawn();
    expect(f.size.textWidth.value).toBe(122);
    f.mirror.scrollWidth = 200;
    f.text.value = 'Call mum tomorrow';
    await nextTick();
    expect(f.size.textWidth.value).toBe(202);
    f.stop();
  });

  it('[UI-68] a new task’s wrapping field as tall as its text, as the text changes, its scroll followed by the mirror', async () => {
    const f = field({ wraps: true });
    f.size.drawn();
    expect(f.el.style.height).toBe('40px');
    f.el.scrollHeight = 64;
    f.el.scrollTop = 8;
    f.text.value = 'Call mum about the trip to the coast next month';
    await nextTick();
    expect([f.el.style.height, f.scrollTop.value]).toEqual(['64px', 8]);
    expect(f.size.textWidth.value).toBeNull(); // no width outside the row editor
    f.stop();
  });

  it('[UI-68] it grows again when its width changes or the fonts finish loading, until it goes', () => {
    const f = field({ wraps: true });
    f.size.drawn();
    expect(f.heard).toEqual(['observe']);
    f.el.scrollHeight = 64;
    f.widthChanged();
    expect(f.el.style.height).toBe('64px');
    f.el.scrollHeight = 88;
    f.fonts.dispatchEvent(new Event('loadingdone'));
    expect(f.el.style.height).toBe('88px');
    f.size.gone();
    expect(f.heard).toEqual(['observe', 'disconnect']);
    f.el.scrollHeight = 20;
    f.fonts.dispatchEvent(new Event('loadingdone'));
    expect(f.el.style.height).toBe('88px');
    f.stop();
  });

  it('[UI-70] a field that doesn’t wrap, or isn’t drawn, is never sized or watched', () => {
    for (const o of [{ wraps: false }, { wraps: true, drawn: false }]) {
      const f = field(o);
      f.size.drawn();
      expect([f.el.style.height, f.heard]).toEqual(['', []]);
      f.stop();
    }
  });
});
