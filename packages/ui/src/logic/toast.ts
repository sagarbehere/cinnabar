// [UI-72] Toasts (ADR 060): what is showing, how long it stays, and when its Undo no longer applies.
// Pure: the timers are injected, and `Toast.vue` only reports the pointer and focus.
import { TOAST_MS, TOAST_PHONE_MS, type Timers } from './timing';

export interface ToastState {
  message: string;
  /** The undo history's version the Undo is for (`UndoStack.version` when the toast was shown). */
  undoVersion?: number;
}

/** What holds a toast in place: the pointer over it, keyboard focus inside it. */
export type ToastHold = 'pointer' | 'focus';

/**
 * `version`: the undo history's version now (`UndoStack.version`), stamped on an Undo toast when shown. `phone`: whether
 * the phone's arrangement is shown now, where a toast stays `TOAST_PHONE_MS`, not `TOAST_MS` ([UI-72], ADR 192).
 */
export function createToasts(o: {
  timers: Timers;
  version: () => number;
  phone: () => boolean;
  changed: (toast: ToastState | null) => void;
}) {
  let current: ToastState | null = null;
  let timer: unknown = null;
  const holds = new Set<ToastHold>();
  const stop = () => {
    if (timer !== null) o.timers.clear(timer);
    timer = null;
  };
  const countDown = () => {
    stop();
    if (current && holds.size === 0) timer = o.timers.set(() => replace(null), o.phone() ? TOAST_PHONE_MS : TOAST_MS);
  };
  const replace = (next: ToastState | null) => {
    if (next === null) {
      stop();
      holds.clear(); // its element is gone, so no leave event will come
      if (current === null) return;
    }
    current = next;
    o.changed(next);
  };
  return {
    get current(): ToastState | null {
      return current;
    },
    /** Shows a toast, replacing any; with Undo, for the history as it is now. */
    show(message: string, action?: 'Undo'): void {
      replace(action ? { message, undoVersion: o.version() } : { message });
      countDown();
    },
    /** The pointer or focus entered (`true`) or left the toast: held while either is in, a fresh TOAST_MS (TOAST_PHONE_MS on the phone) once both are out. */
    hold(kind: ToastHold, on: boolean): void {
      if (on) holds.add(kind);
      else holds.delete(kind);
      if (holds.size > 0) stop();
      else countDown();
    },
    /** After any command: an Undo toast for another state of the history goes. */
    historyMoved(): void {
      if (current?.undoVersion !== undefined && current.undoVersion !== o.version()) replace(null);
    },
    dismiss(): void {
      replace(null);
    },
  };
}
