// [UI-86] ADR 173 decision 7: whether key glyphs show, from the window's last input (`glyphsAfter`, D78). The one place that
// listens for it; the store and the components are given `shown`, a ref read each time, so what they draw follows it.
// ADR 233: and when the person last acted (a key, a tap or click, typing or pasting), which a reload must not lose.
import { glyphsAfter, isTextField, timerNow } from '@cinnabar/ui/logic';
import { ref } from 'vue';

export interface KeyGlyphs {
  /** Whether key glyphs show now: reactive. */
  shown: () => boolean;
  /** ADR 233: when the person last pressed, tapped, clicked, typed or pasted, by `timerNow`; null if never. */
  lastInput: () => number | null;
}

/** The window's key glyphs: before any input, shown where the main pointer is fine (a mouse or a trackpad), so a phone opens without them. */
export function windowKeyGlyphs(win: Pick<Window, 'matchMedia' | 'addEventListener'>): KeyGlyphs {
  const shown = ref(win.matchMedia('(pointer: fine)').matches);
  let last: number | null = null;
  const acted = () => void (last = timerNow());
  // Captured, so the press that opens a dialog or a menu has set them before it is drawn.
  win.addEventListener(
    'pointerdown',
    (e) => {
      acted();
      shown.value = glyphsAfter(shown.value, { kind: 'pointer', pointerType: e.pointerType });
    },
    { capture: true, passive: true },
  );
  win.addEventListener('input', acted, { capture: true, passive: true }); // typing, dictation, an IME's text
  win.addEventListener('paste', acted, { capture: true, passive: true });
  // arch-exception(key-handler): observes every press, captured before a scope stops it, to tell a keyboard from a touch; it handles no key and stops nothing
  win.addEventListener(
    'keydown',
    (e) => {
      acted();
      const inTextField = isTextField(e.target as Element | null);
      shown.value = glyphsAfter(shown.value, {
        kind: 'key',
        key: e.key,
        withModifier: e.metaKey || e.ctrlKey || e.altKey,
        composing: e.isComposing,
        inTextField,
      });
    },
    { capture: true },
  );
  return { shown: () => shown.value, lastInput: () => last };
}
