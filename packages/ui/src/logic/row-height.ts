// The iPhone check's P3: a row's height for the list's virtualizer ([UI-56] rows as tall as their titles). On the phone
// the list stays mounted, hidden, under the views screen or a task's screen, so Back returns to it as it was; there every drawn row
// measures 0, and a list of 0px rows holds hundreds in a screen: at 10,000 tasks about 900 were rendered and torn down
// in one go, a second or two on the main thread as the views screen came (2 s in Chromium at 2× throttle).
import { measureElement, type Virtualizer } from '@tanstack/vue-virtual';
import { onBeforeUnmount, onMounted, type Ref } from 'vue';

/**
 * [UI-87] Whether an element is drawn: on the phone a screen under another stays mounted, hidden, and every size it reads
 * is 0 (architecture §5). The one test of it (R-365): a row's height, the row probe, the list's offset and its reveal ask it.
 */
export const isDrawn = (el: Element | null | undefined): boolean => !!el && el.getClientRects().length > 0;

/**
 * An observer that calls `changed` when a drawn element's width changes, not its height (a field that grows to its text
 * would call itself again). Hidden, it keeps the width it had ([UI-87]; review F3 of 1a4077e).
 */
export function widthWatcher(changed: () => void): ResizeObserver {
  let width = -1;
  return new ResizeObserver(([entry]) => {
    if (!entry || !isDrawn(entry.target) || entry.contentRect.width === width) return;
    width = entry.contentRect.width;
    changed();
  });
}

/** A drawn row's measured height; a row not drawn (inside a hidden list) keeps the height it had, or its estimate. */
export function rowHeight<E extends Element>(
  el: E,
  entry: ResizeObserverEntry | undefined,
  list: Virtualizer<HTMLElement, E>,
): number {
  if (isDrawn(el)) return measureElement(el, entry, list);
  const index = list.indexFromElement(el);
  return list.itemSizeCache.get(list.options.getItemKey(index)) ?? list.options.estimateSize(index);
}

/**
 * R-261 [UI-87] The virtualizer's guesses at a row's height, taken from `next` (the tokens as drawn now): whether they
 * changed, so the heights measured before must go. The same sizes keep them: a list shown again (B-116) is where it was.
 */
export function rowEstimates(
  estimated: { task: number; heading: number },
  next: { task: number; heading: number },
): boolean {
  if (estimated.task === next.task && estimated.heading === next.heading) return false;
  Object.assign(estimated, next);
  return true;
}

/** A length token in px, as drawn (`tokens.css`). */
export const tokenPx = (name: string, el?: HTMLElement) =>
  parseFloat(getComputedStyle(el ?? document.documentElement).getPropertyValue(name));

/** The virtualizer's first guess at a row's height, before it measures it: the tokens the rows are drawn with. */
export const drawnEstimates = () => ({ task: tokenPx('--row-h'), heading: tokenPx('--heading-h') });

/**
 * R-261: whatever changes `--row-h` (the text size, [UI-94]; the phone's arrangement, [UI-24]; a finger's sizes, [UI-32])
 * changes every row's height: a hidden probe drawn at it tells the list (`resized`), while the probe is drawn.
 */
export function useRowProbe(probe: Readonly<Ref<HTMLElement | undefined>>, resized: () => void): void {
  const size = new ResizeObserver(() => {
    if (isDrawn(probe.value)) resized(); // P3: hidden (a screen over it on the phone: the views screen, a task's), nothing changed size
  });
  onMounted(() => probe.value && size.observe(probe.value));
  onBeforeUnmount(() => size.disconnect());
}
