// What a toast is, and how the caller shows what its words name (ADR 061): read by every module that words one.
import type { Clock } from '../clock';

/** How the caller shows what the words name. */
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
