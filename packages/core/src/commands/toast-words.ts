// What a toast is, and what its words need from the caller (ADR 061): read by every module that words one.
import type { Clock } from '../clock';

/** What the words need from the caller: whose today their dates count from, and how titles and values are shown. */
export interface ToastWords {
  /** Whose today a date's words are relative to (filter's `formatDayDate`, R-477). */
  clock: Pick<Clock, 'today'>;
  titleOf: (id: string) => string | undefined;
  /** A field's value as the value codec writes it (`fieldValueText`: an option's label, `1h 30m`, yes/no; [PROP-20]); none for a field it doesn't know. */
  valueText: (field: string, value: unknown) => string | undefined;
}

export interface CommandToast {
  message: string;
  /** Whether it offers Undo ([UI-72]). */
  undo: boolean;
}
