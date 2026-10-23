// [CMD-28] B-58 (D63): a character typed before the field a key before it opens had the focus goes into that field once
// it has: the queue calls this at the character's turn. The DOM's half; which keys are carried is `keyTurn`'s.
import { isTextField } from '@cinnabar/ui/logic';
import { nextTick } from 'vue';
import { typesAheadAtPress, type KeyTurnState } from './escape';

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
 * Whether a press on `target` can be typed ahead: one on the list ([CMD-28]), where the focus is between a key that
 * opens a field and the field taking it. Elsewhere the page keeps its keys (a button's Space, Help's scrolling, [CMD-51]).
 */
export const typesAhead = (target: EventTarget | null): boolean => target instanceof Element && target.closest('[role=tree]') !== null;

/**
 * [CMD-28] B-58: queues a press's character (`typed`, on the list) for a field that opens before its turn, when
 * `typesAheadAtPress` says it waits; its work is reported as the key scopes report a key's (R-121). True when it was
 * queued, so the page's default is prevented.
 */
export function waitForField(
  press: { keys: string | null; typed: string | null; outcome: 'ran' | 'kept' | 'none' },
  store: { state: KeyTurnState & { drag: unknown }; runKey: (keys: string, text: string) => Promise<void>; showProblem: (error: unknown, id: string) => void } | null,
): boolean {
  if (!press.keys || !press.typed || !store || !typesAheadAtPress(press.outcome, store.state)) return false;
  store.runKey(press.keys, press.typed).catch((error: unknown) => store.showProblem(error, 'A key'));
  return true;
}
