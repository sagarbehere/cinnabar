// [UI-88] The on-screen keyboard's height while it is up (`keyboardInset`), kept on the root as `--keyboard-inset`, so a
// sheet on the phone sits above it, and how far iOS scrolled the visual viewport down (`shownTop`) as
// `--shown-top`, so a sheet is never taller than what is shown and its field stays in sight (the iPhone check's I2)
// (`packages/ui/src/styles/app.css`); and, while it is up (`keyboardShown`), marks the root (`data-keyboard`), so a dialog in the desktop's
// arrangement (an iPad) moves to the top of what is shown (the iPad check's K1).
import {
  followShown,
  keyboardInset,
  keyboardShown,
  SHOWN_PADDING,
  shownPadding,
  shownTop,
  type Listened,
  type ShownPadding,
} from '@cinnabar/ui/logic';
import { provide, ref, watch, type Ref } from 'vue';

type Viewport = Pick<VisualViewport, 'height' | 'offsetTop'> & Listened;
type Root = Pick<HTMLElement, 'clientHeight' | 'clientWidth' | 'toggleAttribute'> & {
  style: Pick<CSSStyleDeclaration, 'setProperty'>;
};

/** [UI-121] Whether the on-screen keyboard is up, as the store is told it (`followKeyboard`), so it reads no `window`. */
export interface Keyboard {
  /** Whether the on-screen keyboard is up now (`keyboardShown`: however far iOS scrolled to a field). */
  up: () => boolean;
  /** Calls `listener` whenever that changes. */
  follow: (listener: (up: boolean) => void) => void;
}

/**
 * Keeps `--keyboard-inset` and `--shown-top` on `root` (the document element, whose height is the layout viewport's) as
 * the visual viewport resizes and scrolls, and returns whether the keyboard is up ([UI-121] ADR 261 decision 4: the one
 * measure, for a phone's date picker). A browser without a visual viewport leaves the token's 0: its keyboard is never up.
 */
export function followKeyboard(viewport: Viewport | null, root: Root, onShown: () => void = () => undefined): Keyboard {
  const listeners: ((up: boolean) => void)[] = [];
  const keyboard: Keyboard = { up: () => false, follow: (listener) => void listeners.push(listener) };
  if (!viewport) return keyboard;
  let up = false;
  keyboard.up = () => up;
  const set = () => {
    const shown = keyboardShown(root.clientHeight, viewport); // up, though iOS scrolled its whole height to a field
    root.style.setProperty('--keyboard-inset', `${keyboardInset(root.clientHeight, viewport)}px`);
    root.toggleAttribute('data-keyboard', shown); // [UI-88] K1: the desktop's dialogs move up to what is shown
    root.style.setProperty('--shown-top', `${shownTop(viewport)}px`);
    onShown(); // after the tokens it may measure
    if (up === shown) return;
    up = shown;
    for (const listener of listeners) listener(up);
  };
  followShown(viewport, set); // for the page's life
  set();
  return keyboard;
}

/**
 * [UI-88] K1, B-81: a placed popover's room (`shownPadding`), measured from `area` (`.shown-area`) once it is drawn and
 * at each `measure`, which `followKeyboard` calls as what is shown moves; provided to the placed popovers (`SHOWN_PADDING`),
 * so it is called in the app's setup.
 */
export function shownRoom(root: Pick<HTMLElement, 'clientHeight'>): {
  area: Ref<HTMLElement | undefined>;
  measure: () => void;
} {
  const area = ref<HTMLElement>();
  const padding = ref<ShownPadding>({ top: 0, bottom: 0 });
  const measure = () => void (area.value && (padding.value = shownPadding(area.value, root)));
  watch(area, measure);
  provide(SHOWN_PADDING, () => padding.value);
  return { area, measure };
}
