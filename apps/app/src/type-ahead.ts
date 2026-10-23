// [CMD-28] B-58 (D63): a character typed before the field a key before it opens had the focus goes into that field once
// it has: the queue calls this at the character's turn. The DOM's half; which keys are carried is `keyTurn`'s.
import { isTextField } from '@cinnabar/ui/logic';
import { nextTick } from 'vue';

/** The focused element, when it is a text field. */
const focusedField = (doc: Document): Element | null => (isTextField(doc.activeElement) ? doc.activeElement : null);

/** Resolves with the text field that has the focus now, or takes it within `waitMs`; else null. */
async function fieldWithFocus(doc: Document, waitMs: number): Promise<Element | null> {
  await nextTick(); // the field the job before opened is drawn and focuses itself after it
  const now = focusedField(doc);
  if (now) return now;
  return new Promise((resolve) => {
    const done = (field: Element | null) => {
      doc.removeEventListener('focusin', onFocus);
      clearTimeout(timer);
      resolve(field);
    };
    const onFocus = () => {
      const field = focusedField(doc);
      if (field) done(field);
    };
    const timer = setTimeout(() => done(null), waitMs);
    doc.addEventListener('focusin', onFocus);
  });
}

/**
 * Types `text` into the text field that has the focus, or takes it within `waitMs`, at its caret, as the browser
 * types (its `input` event, its undo); with no field by then, the text is dropped ([CMD-28]).
 */
export const typeAhead = (doc: Document, waitMs: number) => async (text: string): Promise<void> => {
  if (!(await fieldWithFocus(doc, waitMs))) return;
  // `execCommand` is deprecated but the one way to type into any focused field as the browser does (its input event, its undo), in Chromium and WebKit alike
  doc.execCommand('insertText', false, text);
};

/**
 * Whether a press on `target` can be typed ahead: one on the list or on the page itself, where the focus is between a
 * key that opens a field and the field taking it. A control's own keys (a button's Space, a field's letters) stay its own.
 */
export const typesAhead = (target: EventTarget | null): boolean =>
  target instanceof Element && (target === target.ownerDocument.body || target.closest('[role=tree]') !== null);
