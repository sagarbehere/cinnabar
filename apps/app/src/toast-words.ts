// How the app shows what a toast's words name: dates, task titles and property values ([DROP-09],
// ADR 061). Core words the toast and shows its dates as of the clock (R-477); the app passes titles and values.
import { fieldValueText, type Clock, type Schema, type ToastWords } from '@cinnabar/core';

export const toastWordsFor = (clock: Pick<Clock, 'today'>, schema: Schema | null): ToastWords => ({
  clock,
  titleOf: (id) => schema?.filter.tasks?.titleOf(id),
  valueText: (field, value) => fieldValueText(schema?.filter ?? { properties: [] }, field, value),
});
