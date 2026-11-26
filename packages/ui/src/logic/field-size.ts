// [UI-68] [UI-70] The entry field's size as its text changes: in the row editor, the text's width, so the task's own
// fields (tints) follow it; in a new task's field, which wraps (B-111), its height, growing to four lines, then scrolling.
import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { widthWatcher } from './row-height';

/** What the field's size reads. */
export interface SizedField {
  input: Readonly<Ref<HTMLInputElement | HTMLTextAreaElement | null>>;
  /** The mirror of the text drawn behind the input. */
  mirror: Readonly<Ref<HTMLElement | null>>;
  text: () => string;
  /** The row editor's field: one line, its tints after it. */
  editing: boolean;
  /** A new task's field: its text wraps. */
  wraps: boolean;
  /** The input's scroll from the top, which the mirror follows. */
  scrollTop: Ref<number>;
}

/** What else the size hears: the field's width changing, and the page's fonts finishing loading. */
export interface FieldSizeHost {
  watchWidth: (changed: () => void) => Pick<ResizeObserver, 'observe' | 'disconnect'>;
  fonts: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
}

/** The field's size, kept as the text changes; `drawn` and `gone` as the field is drawn and goes. */
export function fieldSize(f: SizedField, host: FieldSizeHost) {
  /** The editable text's width in the row editor (null: not measured). */
  const textWidth = ref<number | null>(null);
  function measure() {
    if (f.editing) textWidth.value = f.mirror.value ? f.mirror.value.scrollWidth + 2 : null;
  }
  /** [UI-68] B-111: the wrapping field as tall as its text, up to its four lines (its CSS `max-height`), then scrolling. */
  function grow() {
    const el = f.input.value;
    if (!f.wraps || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
    f.scrollTop.value = el.scrollTop; // a shorter field may have scrolled; the caret is the person's to move, never read here
  }
  /**
   * The field's width changed (a phone turned, a pane opened, a layout that came late): its text wraps anew. Only the width
   * is followed, so the height `grow` sets doesn't call it again; and whenever fonts finish loading, which may wrap differently.
   */
  const widthWatch = host.watchWidth(grow);
  watch(f.text, () => (measure(), grow()), { flush: 'post' }); // after the text is drawn
  return {
    textWidth,
    drawn() {
      measure();
      grow();
      if (!f.wraps || !f.input.value) return;
      widthWatch.observe(f.input.value);
      host.fonts.addEventListener('loadingdone', grow);
    },
    gone() {
      widthWatch.disconnect();
      host.fonts.removeEventListener('loadingdone', grow);
    },
  };
}

/** The editable text's width in the row editor (null: not measured), kept as the text changes. */
export function useFieldSize(f: SizedField) {
  const size = fieldSize(f, { watchWidth: widthWatcher, fonts: document.fonts });
  onMounted(size.drawn);
  onBeforeUnmount(size.gone);
  return size.textWidth;
}
