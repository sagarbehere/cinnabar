// What a toast is, and what its words need from the caller (ADR 061): read by every module that words one.
import type { Clock } from '../clock';
import type { Schema } from '../query';
import { fieldValueText } from '../values';

/** What the words need from the caller: whose today their dates count from, and how titles and values are shown. */
export interface ToastWords {
  /** Whose today a date's words are relative to (filter's `formatDayDate`, R-477). */
  clock: Pick<Clock, 'today'>;
  titleOf: (id: string) => string | undefined;
  /** A field's value as the value codec writes it (`fieldValueText`: an option's label, `1h 30m`, yes/no; [PROP-20]); none for a field it doesn't know. */
  valueText: (field: string, value: unknown) => string | undefined;
}

/**
 * [DROP-09] ADR 061: how a toast's words name dates, task titles and property values, as of `clock` and `schema`: the one
 * builder, for the app's toasts and drag callout and core's step names (review F2 of 28e198b).
 */
export const toastWordsFor = (clock: Pick<Clock, 'today'>, schema: Schema | null): ToastWords => ({
  clock,
  titleOf: (id) => schema?.filter.tasks?.titleOf(id),
  valueText: (field, value) => fieldValueText(schema?.filter ?? { properties: [] }, field, value),
});

export interface CommandToast {
  message: string;
  /** Whether it offers Undo ([UI-72]). */
  undo: boolean;
}
