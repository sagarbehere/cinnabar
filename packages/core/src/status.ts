// [DATA-06] How a stored status reads (ADR 113): `done` only when it is `done`; anything else, `NULL`
// included, reads as `open`. Writes refuse any other value, but sync and an older version can store one
// (§4 rule 3); no repair writes over it (ADR 251: a newer version's status, or a damaged one, stays as stored until the
// person completes the task). Every reader goes through here: SQL by `statusIs` and `readStatus`, code by `statusOf`.
import { STATUS_VALUES, type Status } from '@cinnabar/filter';

const col = (alias?: string) => (alias ? `${alias}.status` : 'status');

/** SQL: whether a `task` row's status reads as `state`. */
export const statusIs = (state: Status, alias?: string): string =>
  state === 'done' ? `${col(alias)} IS 'done'` : `${col(alias)} IS NOT 'done'`;

/** SQL: the status as read, for a projection (`tasks_v`). */
export const readStatus = (alias?: string): string =>
  `CASE WHEN ${statusIs('done', alias)} THEN 'done' ELSE 'open' END`;

/** A raw row's status, as read. */
export const statusOf = (stored: unknown): Status => (stored === 'done' ? 'done' : 'open');

/** ADR 250 decision 11: whether a stored status is one this version knows; absent (NULL) reads as open, as always. */
export const knownStatus = (stored: unknown): boolean =>
  stored === null || (STATUS_VALUES as readonly unknown[]).includes(stored);
