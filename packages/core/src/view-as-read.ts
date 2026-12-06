// ADR 250 decisions 4 and 17: a view's editable fields as the agent reads them (`list_views`), which a stale-edit check
// reads again to compare with what the agent read ([AGENT-23]).
import { formatFilter } from '@cinnabar/filter';
import type { Schema } from './query';
import { viewInputOf, type View, type ViewEdit } from './views';

/** [AGENT-23] A view's editable fields as read: as every editor starts from them (`viewInputOf`), its filter as text. */
export type ViewFieldsAsRead = Required<Omit<ViewEdit, 'filter'>> & { filter: string };

/** The fields a view's patch may name, each read (`ViewFieldsAsRead`'s keys). */
export type ViewField = keyof ViewFieldsAsRead;

/**
 * [AGENT-23] A stored view's editable fields as the agent reads them: the decoded values its editors start from, the filter
 * as its text in `schema`'s words (tasks named by title while unique, so `list_views` and the check read it alike).
 */
export function viewFieldsAsRead(view: View, schema: Schema): ViewFieldsAsRead {
  const input = viewInputOf(view, schema.filter); // every field an edit may change, so a new one is read too
  return { ...input, icon: input.icon ?? null, filter: formatFilter(view.filter, schema.filter) } as ViewFieldsAsRead;
}
