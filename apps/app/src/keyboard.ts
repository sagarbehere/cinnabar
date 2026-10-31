// [UI-88] The on-screen keyboard's height while it is up (`keyboardInset`), kept on the root as `--keyboard-inset`, so a
// sheet on the phone sits above it, and how far iOS scrolled the visual viewport down (`shownBox`'s top) as
// `--shown-top`, so a sheet is never taller than what is shown and its field stays in sight (the iPhone check's I2)
// (`packages/ui/src/styles/app.css`); and, while it is up, marks the root (`data-keyboard`), so a dialog in the desktop's
// arrangement (an iPad) moves to the top of what is shown (the iPad check's K1).
import { followShown, keyboardInset, shownBox, type Listened } from '@cinnabar/ui/logic';

type Viewport = Pick<VisualViewport, 'height' | 'offsetTop'> & Listened;
type Root = Pick<HTMLElement, 'clientHeight' | 'clientWidth' | 'toggleAttribute'> & { style: Pick<CSSStyleDeclaration, 'setProperty'> };

/**
 * Keeps `--keyboard-inset` and `--shown-top` on `root` (the document element, whose height is the layout viewport's) as
 * the visual viewport resizes and scrolls. A browser without a visual viewport leaves the token's 0.
 */
export function followKeyboard(viewport: Viewport | null, root: Root): void {
  if (!viewport) return;
  const set = () => {
    const inset = keyboardInset(root.clientHeight, viewport);
    root.style.setProperty('--keyboard-inset', `${inset}px`);
    root.toggleAttribute('data-keyboard', inset > 0); // [UI-88] K1: the desktop's dialogs move up to what is shown
    root.style.setProperty('--shown-top', `${shownBox(root, viewport).top}px`);
  };
  followShown(viewport, set); // for the page's life
  set();
}
