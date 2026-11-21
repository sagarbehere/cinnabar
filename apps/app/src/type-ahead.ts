// [CMD-28] B-58 (D63): a character typed before the field a key before it opens had the focus goes into that field once
// it has: the queue calls this at the character's turn. The DOM's half; which keys are carried is `keyTurn`'s.
import { inTaskList, isTextField } from '@cinnabar/ui/logic';
import { nextTick } from 'vue';
import { typesAheadAtPress, type FieldKeyAhead, type KeyTurnState } from './escape';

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

/** B-95: while a key typed ahead acts in its field (its Enter, dispatched), the page's key handler leaves that key alone. */
let replaying = false;

/**
 * Types `text` into the text field that has the focus, or takes it within `waitMs`, at its caret, as the browser
 * types (its `input` event, its undo); or acts there by `press` (B-95, D101): the field's own key handlers hear it
 * (Enter saves, ↑ ↓ move a picker's choice), and ⌫ or Delete no handler took deletes. With no field by then, the key is
 * dropped ([CMD-28]).
 */
export const typeAhead =
  (doc: Document, waitMs: number) =>
  async (
    what: { text: string } | { press: FieldKeyAhead },
    within: (dispatch: () => void) => Promise<void>,
  ): Promise<void> => {
    const field = await fieldWithFocus(doc, waitMs);
    if (!field) return;
    // `execCommand` is deprecated but the one way to type into any focused field as the browser does (its input event, its undo), in Chromium and WebKit alike;
    // B-160 (review F2 of 043eabb): inside `within`, so what its input event queues (the quick filter's narrowing) runs in this key's turn too
    if ('text' in what) return within(() => void doc.execCommand('insertText', false, what.text));
    const shift = what.press.startsWith('Shift+');
    const key = shift ? what.press.slice('Shift+'.length) : what.press;
    const press = new KeyboardEvent('keydown', { key, shiftKey: shift, bubbles: true, cancelable: true });
    // B-160: what the field's handlers queue (the entry row's Enter: its new task) runs in this key's turn, before later keys
    await within(() => {
      replaying = true;
      try {
        field.dispatchEvent(press); // the field's own handlers first (review F5 of c045c61: ⌫ keeping what was recognised as text)
      } finally {
        replaying = false;
      }
    });
    if (press.defaultPrevented) return;
    if (key === 'Backspace')
      await within(() => void doc.execCommand('delete')); // a dispatched key does no editing of its own
    else if (key === 'Delete') await within(() => void doc.execCommand('forwardDelete'));
  };

/**
 * Whether a press on `target` can be typed ahead: one on the list ([CMD-28]), where the focus is between a key that
 * opens a field and the field taking it. Elsewhere the page keeps its keys (a button's Space, Help's scrolling, [CMD-51]).
 */
export const typesAhead = (target: EventTarget | null): boolean => target instanceof Element && inTaskList(target);

/**
 * [CMD-28] B-58: queues a press's character (`typed`, on the list) for a field that opens before its turn, when
 * `typesAheadAtPress` says it waits; its work is reported as the key scopes report a key's (R-121). True when it was
 * queued, so the page's default is prevented.
 */
export function waitForField(
  press: { keys: string | null; typed: string | null; outcome: 'ran' | 'kept' | 'none' },
  store: {
    state: KeyTurnState & { drag: unknown };
    runKey: (keys: string, text?: string) => Promise<void>;
    showProblem: (error: unknown, id: string) => void;
  } | null,
): boolean {
  if (!press.keys || !press.typed || !store || !typesAheadAtPress(press.outcome, store.state)) return false;
  store.runKey(press.keys, press.typed).catch((error: unknown) => store.showProblem(error, 'A key'));
  return true;
}

/**
 * [CMD-28] B-95 (D101): a key pressed in a text field while characters typed ahead for it still wait their turn waits
 * behind them, so a burst keeps its order: a character (`typed`) to be typed at its turn, Enter and ⌫ to act there, Esc
 * to close what is innermost, any other key (Tab, an arrow) dropped at its turn. True when it was queued, so the field
 * doesn't take it now.
 */
export function waitBehindTyped(
  press: { keys: string | null; typed: string | null },
  store: {
    typingAhead: () => boolean;
    runKey: (keys: string, text?: string, o?: { fromField?: boolean }) => Promise<void>;
    showProblem: (error: unknown, id: string) => void;
  } | null,
): boolean {
  if (!press.keys || !store || replaying || !store.typingAhead()) return false;
  store
    .runKey(press.keys, press.typed ?? undefined, { fromField: true })
    .catch((error: unknown) => store.showProblem(error, 'A key'));
  return true;
}
