// [UI-88] The on-screen keyboard's height while it is up (`keyboardInset`), kept on the root as `--keyboard-inset`, so a
// sheet on the phone sits above it, and how far iOS scrolled the visual viewport down (`shownTop`) as
// `--shown-top`, so a sheet is never taller than what is shown and its field stays in sight (the iPhone check's I2)
// (`packages/ui/src/styles/app.css`); and, while it is up, marks the root (`data-keyboard`), so a dialog in the desktop's
// arrangement (an iPad) moves to the top of what is shown (the iPad check's K1).
import {
  followShown,
  keyboardInset,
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

/**
 * Keeps `--keyboard-inset` and `--shown-top` on `root` (the document element, whose height is the layout viewport's) as
 * the visual viewport resizes and scrolls. A browser without a visual viewport leaves the token's 0.
 */
export function followKeyboard(viewport: Viewport | null, root: Root, onShown: () => void = () => undefined): void {
  if (!viewport) return;
  const set = () => {
    const inset = keyboardInset(root.clientHeight, viewport);
    root.style.setProperty('--keyboard-inset', `${inset}px`);
    root.toggleAttribute('data-keyboard', inset > 0); // [UI-88] K1: the desktop's dialogs move up to what is shown
    root.style.setProperty('--shown-top', `${shownTop(viewport)}px`);
    onShown(); // after the tokens it may measure
  };
  followShown(viewport, set); // for the page's life
  set();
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
