// What a toast is, and what its words need from the caller (ADR 061): read by every module that words one.
import type { Clock } from '../clock';
import { findProperty, findPropertyByKey, type Schema } from '../query';
import { builtinName } from '@cinnabar/filter';
import { shortText } from '../title-text';
import { fieldValueText } from '../values';

/** What the words need from the caller: whose today their dates count from, and how titles and values are shown. */
export interface ToastWords {
  /** Whose today a date's words are relative to (filter's `formatDayDate`, R-477). */
  clock: Pick<Clock, 'today'>;
  titleOf: (id: string) => string | undefined;
  /** A field's value as the value codec writes it (`fieldValueText`: an option's label, `1h 30m`, yes/no; [PROP-20]), cut short as a title is (`shortText`, [UI-72]); none for a field it doesn't know. */
  valueText: (field: string, value: unknown) => string | undefined;
  /** ADR 229: a field by the name people see: a property's name, a built-in field's as Settings shows it ("Due date"). */
  nameOf: (field: string) => string;
  /** ADR 229: a property's key by its id, as a step's rows name it (none: a property this schema doesn't hold). */
  keyOf: (propertyId: string) => string | undefined;
}

/**
 * [DROP-09] ADR 061: how a toast's words name dates, task titles and property values, as of `clock` and `schema`: the one
 * builder, for the app's toasts and drag callout and core's step names (review F2 of 28e198b).
 */
export const toastWordsFor = (clock: Pick<Clock, 'today'>, schema: Schema | null): ToastWords => ({
  clock,
  titleOf: (id) => schema?.filter.tasks?.titleOf(id),
  valueText: (field, value) => {
    const text = fieldValueText(schema?.filter ?? { properties: [] }, field, value);
    return text === undefined ? undefined : shortText(text);
  },
  nameOf: (field) => {
    const p = schema && findPropertyByKey(schema, field, { flagged: true });
    return p ? p.name : builtinName(field);
  },
  keyOf: (id) => (schema ? findProperty(schema, id, { flagged: true, hidden: true })?.key : undefined),
});

export interface CommandToast {
  message: string;
  /** Whether it offers Undo ([UI-72]). */
  undo: boolean;
}
