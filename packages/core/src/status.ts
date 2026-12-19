// [DATA-06] How a stored status reads (ADR 113): `done` only when it is `done`; anything else, `NULL`
// included, reads as `open`. Writes refuse any other value, but sync and an older version can store one
// (§4 rule 3); no repair writes over it (ADR 251: a newer version's status, or a damaged one, stays as stored until the
// person completes the task). Every reader goes through here: SQL by `statusIs` and `readStatus`, code by `statusOf`,
// each the fixed-words column's (`fixed-column.ts`).
import { FIXED_COLUMNS } from './fixed-column';

const STATUS = FIXED_COLUMNS.status;

/** SQL: whether a `task` row's status reads as `state`. */
export const statusIs = STATUS.is;

/** SQL: the status as read, for a projection (`tasks_v`). */
export const readStatus = STATUS.read;

/** A raw row's status, as read. */
export const statusOf = STATUS.of;

/** ADR 250 decision 11: whether a stored status is one this version knows; absent (NULL) reads as open, as always. */
export const knownStatus = STATUS.known;
