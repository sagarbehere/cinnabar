// [UI-72] Toasts (ADR 060): what is showing, how long it stays, and when its Undo no longer applies.
// Pure: the timers are injected, and `Toast.vue` only reports the pointer and focus.
import { TOAST_MS } from './timing';

export interface ToastState {
  message: string;
  action?: 'Undo';
  /** The undo history's version the Undo is for (`UndoStack.version` when the toast was shown). */
  undoVersion?: number;
}

export interface ToastTimers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

/** The browser's timers, for the app; tests pass fake ones. */
export const windowTimers: ToastTimers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

/** What holds a toast in place: the pointer over it, keyboard focus inside it. */
export type ToastHold = 'pointer' | 'focus';

/** `version`: the undo history's version now (`UndoStack.version`), stamped on an Undo toast when shown. */
export function createToasts(o: { timers: ToastTimers; version: () => number; changed: (toast: ToastState | null) => void }) {
  let current: ToastState | null = null;
  let timer: unknown = null;
  const holds = new Set<ToastHold>();
  const stop = () => {
    if (timer !== null) o.timers.clear(timer);
    timer = null;
  };
  const countDown = () => {
    stop();
    if (current && holds.size === 0) timer = o.timers.set(() => replace(null), TOAST_MS);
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
      replace(action ? { message, action, undoVersion: o.version() } : { message });
      countDown();
    },
    /** The pointer or focus entered (`true`) or left the toast: held while either is in, a fresh 6 s once both are out. */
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

export type Toasts = ReturnType<typeof createToasts>;
