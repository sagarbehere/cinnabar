// ADR 172 decision 1: whether the window is in the phone's arrangement ([UI-24]): narrower than `--phone-max-width`,
// or shorter than `--phone-max-height` with a coarse main pointer (a phone turned sideways). The one place that asks
// the window its size; the store is told, and no component asks again.

export interface Arrangement {
  /** Whether it is the phone's arrangement now. */
  phone: () => boolean;
  /** Calls `listener` whenever that changes (a window resized, a phone turned). */
  follow: (listener: (phone: boolean) => void) => void;
}

/** [UI-24] Marks the root with the arrangement, for the tokens. */
export const markRoot = (root: Pick<Element, 'setAttribute'>, phone: boolean): void => root.setAttribute('data-arrangement', phone ? 'phone' : 'desktop');

/** [UI-32] ADR 172's amendment (OQ-27): marks the root with the main pointer, so the finger's sizes follow it in either arrangement. */
const markPointer = (root: Pick<Element, 'setAttribute'>, coarse: boolean): void => root.setAttribute('data-pointer', coarse ? 'coarse' : 'fine');

/** The main pointer is a finger (a phone, an iPad); a mouse or a trackpad is fine. */
const COARSE_POINTER = '(pointer: coarse)';

/** The query from the two tokens, read from the page's styles (`packages/ui/tokens.css`). */
export function phoneQuery(token: (name: string) => string): string {
  return `(width < ${token('--phone-max-width')}) or ((height < ${token('--phone-max-height')}) and ${COARSE_POINTER})`;
}

/**
 * The window's arrangement, from the query; `root` is marked with it (`data-arrangement`), so the tokens take the phone's
 * sizes there (`packages/ui/tokens.css`, [UI-24]) without a component asking the size.
 */
export function windowArrangement(win: Pick<Window, 'matchMedia' | 'getComputedStyle'>, root: Element): Arrangement {
  const styles = win.getComputedStyle(root);
  const query = win.matchMedia(phoneQuery((name) => styles.getPropertyValue(name).trim()));
  markRoot(root, query.matches);
  query.addEventListener('change', (e) => markRoot(root, e.matches));
  const pointer = win.matchMedia(COARSE_POINTER); // [UI-32] an iPad with a keyboard and a trackpad changes it
  markPointer(root, pointer.matches);
  pointer.addEventListener('change', (e) => markPointer(root, e.matches));
  return {
    phone: () => query.matches,
    follow: (listener) => query.addEventListener('change', (e) => listener(e.matches)),
  };
}
