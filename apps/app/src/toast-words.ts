// How the app shows what a toast's words name: dates, task titles and property values ([DROP-09],
// ADR 061). Core words the toast; the app passes these in.
import { fieldValueText, type Schema, type ToastWords } from '@cinnabar/core';
import { formatDayDate } from '@cinnabar/ui/logic';

export const toastWordsFor = (today: string, schema: Schema | null): ToastWords => ({
  formatDate: (d) => formatDayDate(d, today),
  titleOf: (id) => schema?.filter.tasks?.titleOf(id),
  valueText: (field, value) => fieldValueText(schema?.filter ?? { properties: [] }, field, value),
});
