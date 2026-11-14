// How the app shows what a toast's words name: dates, task titles and property values ([DROP-09],
// ADR 061). Core words the toast; the app passes these in. Its day formatter is the app's one (R-469).
import { fieldValueText, type Schema, type ToastWords } from '@cinnabar/core';
import { formatDayDate } from '@cinnabar/filter';

/** "Sat 3 Oct" for a date, as of `today`: the formatter core's words take, wherever the app passes one. */
export const dayDateFor = (today: string) => (date: string): string => formatDayDate(date, today);

export const toastWordsFor = (today: string, schema: Schema | null): ToastWords => ({
  formatDate: dayDateFor(today),
  titleOf: (id) => schema?.filter.tasks?.titleOf(id),
  valueText: (field, value) => fieldValueText(schema?.filter ?? { properties: [] }, field, value),
});
