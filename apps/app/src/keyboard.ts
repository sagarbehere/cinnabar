// [UI-88] The on-screen keyboard's height while it is up (`keyboardInset`), kept on the root as `--keyboard-inset`, so a
// sheet on the phone sits above it (`packages/ui/src/styles/app.css`).
import { keyboardInset } from '@cinnabar/ui/logic';

type Viewport = Pick<VisualViewport, 'height' | 'offsetTop'> & { addEventListener: (type: 'resize' | 'scroll', listener: () => void) => void };
type Root = Pick<HTMLElement, 'clientHeight'> & { style: Pick<CSSStyleDeclaration, 'setProperty'> };

/**
 * Keeps `--keyboard-inset` on `root` (the document element, whose height is the layout viewport's) as the visual viewport
 * resizes and scrolls. A browser without a visual viewport leaves the token's 0.
 */
export function followKeyboard(viewport: Viewport | null, root: Root): void {
  if (!viewport) return;
  const set = () => root.style.setProperty('--keyboard-inset', `${keyboardInset(root.clientHeight, viewport)}px`);
  viewport.addEventListener('resize', set);
  viewport.addEventListener('scroll', set);
  set();
}
