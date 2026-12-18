// ADR 250 decisions 4 and 17: writes from outside the app's editors that refuse a stale edit ([AGENT-23]). Each field a
// call sets carries the value the agent read for it (`expected`), as `get_task` or `list_views` returned it; the field is
// read again the same way in the step and the two compared after decoding both. Any field changed since: nothing is
// written, and the answer lists each with its value now. "Since" is as far as this device has heard: a change not yet
// synced here, like any later write, is overwritten column by column (§4). This module alone brands a view's patch
// (`changed-brand`): what passed the check is exactly what is set.
import { DATE_FIELDS, DATE_GROUPS, FLAG_FIELDS, isDateField, isFlagField, parseFilter } from '@cinnabar/filter';
import { asChanged } from '../changed';
import type { CoreContext } from '../context';
import { CoreError } from '../errors';
import { sameJson } from '../json';
import { decodedTasksOf, getTask, propertyByKey, type Schema } from '../query';
import { taskAsRead, type PropertyRead, type TaskAsRead } from '../task-as-read';
import type { Tx } from '../tx';
import { viewFieldsAsRead, type ViewField, type ViewFieldsAsRead } from '../view-as-read';
import { getView, type ViewEdit } from '../views';
import { removeRepeat, setRepeat, type RepeatRemoved, type RepeatSet } from './repeats';
import { checkTaskUpdate, updateTasks, type TaskUpdate } from './tasks';
import { updateView } from './views';

/** [AGENT-23] A field refused as changed since it was read: the task (for a task's field), the field, and its value now, as read. */
export interface StaleField {
  id: string;
  field: string;
  current: unknown;
}

/** [AGENT-23] A set field needs the value read for it, and an expected value needs a field set: refused before anything is read. */
function checkPairs(set: readonly string[], expected: readonly string[], what: string): void {
  const [sets, expects] = [new Set(set), new Set(expected)];
  const missing = set.filter((f) => !expects.has(f));
  if (missing.length) throw new CoreError(`${what} needs the value you read for ${missing.join(', ')}.`);
  const extra = expected.filter((f) => !sets.has(f));
  if (extra.length) throw new CoreError(`${what} doesn’t set ${extra.join(', ')}; leave it out of expected.`);
}

/** [AGENT-23] The fields among `expected` whose canonical form differs from what is read now (`sameJson`, key order ignored). */
function staleOf(
  id: string,
  expected: Readonly<Record<string, unknown>>,
  now: Readonly<Record<string, unknown>>,
  canonical: (field: string, v: unknown) => unknown = (_, v) => v,
): StaleField[] {
  return Object.entries(expected).flatMap(([field, v]) =>
    sameJson(canonical(field, v), canonical(field, now[field])) ? [] : [{ id, field, current: now[field] }],
  );
}

// ---------------------------------------------------------------------------
// Views (decision 17)

/**
 * [AGENT-23] A filter's expected text against the stored filter: the same text as read passes (a filter naming a field the
 * schema no longer has reads as text that doesn't parse back, ADR 098); else its parse, compared with the stored filter.
 */
function sameFilter(expected: unknown, view: { filter: unknown }, read: string, schema: Schema): boolean {
  if (expected === read) return true;
  if (typeof expected !== 'string') return false;
  const parsed = parseFilter(expected, schema.filter);
  return parsed.ok && sameJson(parsed.filter, view.filter);
}

/**
 * [AGENT-23] ADR 250 decision 17: saves a view's fields `set` if each still reads as `expected` (`viewFieldsAsRead`);
 * otherwise writes nothing and returns each changed field. What passed is branded and saved through `updateView`, so its
 * checks run and what any save of the view repairs is written with it ([VIEW-11], [VIEW-18]). The view is read here and
 * again by `updateView`, in the same step on the serial queue, so both read the same row.
 */
export async function updateViewIfUnchanged(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { id: string; set: Partial<ViewEdit>; expected: Partial<Record<ViewField, unknown>> },
): Promise<StaleField[]> {
  const fields = Object.keys(input.set);
  checkPairs(fields, Object.keys(input.expected), 'Updating a view');
  const view = await getView(ctx, input.id);
  const read: ViewFieldsAsRead = viewFieldsAsRead(view, schema);
  const unknown = fields.filter((f) => !Object.hasOwn(read, f));
  if (unknown.length) throw new CoreError(`A view has no field ${unknown.join(', ')}.`);
  const { filter, ...others } = input.expected;
  const stale = staleOf(input.id, others, read);
  if ('filter' in input.expected && !sameFilter(filter, view, read.filter, schema))
    stale.unshift({ id: input.id, field: 'filter', current: read.filter });
  if (stale.length) return stale;
  await updateView(tx, ctx, schema, { id: input.id, view: asChanged(input.set) });
  return [];
}

// ---------------------------------------------------------------------------
// Tasks (decision 4)

/** [UI-104] A repeat set or removed, as the series' words read it (`SeriesStep`'s `set` and `removed`). */
export type RepeatOutcome =
  { step: 'set'; typed: string; set: readonly RepeatSet[] } | { step: 'removed'; removed: readonly RepeatRemoved[] };

/**
 * [AGENT-23] What `update_task` sets on tasks: their fields (`updateTasks`' patch), a repeat's phrase or null to remove it,
 * and text added after each task's notes (`notesAppend`, which carries no expected value).
 */
export interface TaskSet {
  patch?: TaskUpdate;
  repeat?: string | null;
  notesAppend?: string;
}

/** [AGENT-23] Notes added after what a task has, on a line of their own. */
const appended = (notes: string | null | undefined, text: string): string =>
  !notes ? text : notes.endsWith('\n') ? `${notes}${text}` : `${notes}\n${text}`;

/** [AGENT-23] Text added after each task's notes as stored now; a task not live is refused by the update, as any. */
async function appendNotes(tx: Tx, ctx: CoreContext, schema: Schema, append: { ids: readonly string[]; text: string }) {
  for (const id of append.ids) {
    const notes = (await getTask(ctx, schema, id))?.notes;
    await updateTasks(tx, ctx, schema, { ids: [id], patch: { notes: appended(notes, append.text) } });
  }
}

/**
 * [AGENT-23] The read field a set field is checked against: a date's time against its date's whole group (setting either
 * writes the group, [DATA-46]); a flag as its value and own setting; a property by `props.<key>`. A multi-select changed by
 * additions and removals ([AGENT-16]) and tags carry none: they write over nothing the person wrote.
 */
function readFieldOf(field: string): string {
  const group = DATE_FIELDS.find((f) => DATE_GROUPS[f].time === field);
  return group ?? field;
}

/** [AGENT-23] The read fields a call setting `set` must carry expected values for. */
function setFields(schema: Schema, set: TaskSet): string[] {
  if (set.patch) checkTaskUpdate(schema, set.patch); // [AGENT-12] a status or a field it can't change refused as `updateTasks` refuses it
  const out = new Set<string>();
  const { props, tags: _tags, ...fields } = set.patch ?? {};
  for (const [f, v] of Object.entries(fields)) if (v !== undefined) out.add(readFieldOf(f));
  for (const [key, v] of Object.entries(props ?? {})) {
    const p = propertyByKey(schema, key, { flagged: false }); // as `updateTasks` reads it: a key it doesn't know is refused
    if (v !== undefined && !(p.type === 'multi_select' && v !== null)) out.add(`props.${key}`);
  }
  if (set.repeat !== undefined) out.add('repeat');
  return [...out];
}

/** [AGENT-23] A property's value as read, decoded to compare: a select's option by id, a multi-select's ids in order. */
function canonicalValue(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonicalValue).sort();
  return v !== null && typeof v === 'object' && 'id' in v ? (v as { id: unknown }).id : v;
}

/**
 * [AGENT-23] A task's fields as `get_task` read them, keyed as `update_task` sets them (`readFieldOf`); a property as its
 * whole entry (its value, where an inherited one comes from, where a date's time was set), as a date and a flag are whole.
 */
export function taskFieldsAsRead(t: TaskAsRead): Record<string, unknown> {
  const out: Record<string, unknown> = { title: t.title, notes: t.notesDigest, kind: t.kind };
  for (const f of DATE_FIELDS) out[f] = t.dates[f];
  for (const f of FLAG_FIELDS) out[f] = { value: t.flags[f].value, own: t.flags[f].own };
  out.repeat = t.repeat && { phrase: t.repeat.phrase, state: t.repeat.state };
  for (const p of t.properties) out[`props.${p.key}`] = p;
  return out;
}

/** [AGENT-23] A read field decoded to compare: a source by id alone (its title may change), a property's options by id. */
function canonicalTaskField(field: string, v: unknown): unknown {
  if (v === undefined) return null;
  if (isDateField(field) && v !== null && typeof v === 'object') {
    const { from, ...rest } = v as { from?: { id: string } };
    return from ? { ...rest, from: from.id } : rest;
  }
  if (isFlagField(field) || !field.startsWith('props.') || v === null || typeof v !== 'object') return v;
  const { value, from, setIn } = v as Partial<PropertyRead>;
  return { value: canonicalValue(value), from: from?.id ?? null, setIn: setIn ?? null };
}

/** The expected values of one task, keyed as `setFields` names them (a property's under `props`, as the patch's). */
function flatExpected(e: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const { props, ...rest } = e as { props?: Readonly<Record<string, unknown>> };
  return { ...rest, ...Object.fromEntries(Object.entries(props ?? {}).map(([k, v]) => [`props.${k}`, v])) };
}

/**
 * [AGENT-23] ADR 250 decision 4: `update_task`'s write. Each task's `expected` (by id) carries the value read for every
 * field `set` sets, as `get_task` gave it (the notes by `notesDigest`); any task's field changed since refuses the whole
 * call, writing nothing, and returns each with its value now. Otherwise the patch goes through `updateTasks` and a repeat
 * through `setRepeat` or `removeRepeat`, which check what they always check, its outcome returned for the step's words. A
 * repeat goes in a call of its own: it may move a date (one writer of a date group a step, ADR 157), and its words are the
 * repeat's alone ([UI-104]).
 */
export async function updateTasksIfUnchanged(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: {
    ids: readonly string[];
    set: TaskSet;
    expected: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  },
): Promise<{ stale: readonly StaleField[]; repeat?: RepeatOutcome }> {
  const fields = setFields(schema, input.set);
  const { patch, repeat, notesAppend } = input.set;
  if (notesAppend !== undefined && patch?.notes !== undefined)
    throw new CoreError('Give notes or notes_append, one of them.');
  // tags, options and appended notes too, which carry no expected value
  const patched = notesAppend !== undefined || Object.values(patch ?? {}).some((v) => v !== undefined);
  if (repeat !== undefined && patched) throw new CoreError('Set a repeat in a call of its own, without other fields.');
  const ids = [...new Set(input.ids)];
  checkPairs(ids, Object.keys(input.expected), 'Updating tasks');
  for (const id of ids) checkPairs(fields, Object.keys(flatExpected(input.expected[id] ?? {})), 'Updating a task');
  // The tasks read as `get_task` reads each, one query per chunk; one not live is left to the write, which refuses it
  // ([AGENT-04]) before writing anything.
  const stale = (await decodedTasksOf(ctx, schema, ids)).flatMap((t) =>
    staleOf(
      t.id,
      flatExpected(input.expected[t.id] ?? {}),
      taskFieldsAsRead(taskAsRead(t, schema, ctx.clock)),
      canonicalTaskField,
    ),
  );
  if (stale.length) return { stale };
  if (patch) await updateTasks(tx, ctx, schema, { ids, patch });
  if (notesAppend !== undefined) await appendNotes(tx, ctx, schema, { ids, text: notesAppend });
  if (typeof repeat === 'string')
    return {
      stale: [],
      repeat: { step: 'set', typed: repeat, set: await setRepeat(tx, ctx, schema, { ids, phrase: repeat }) },
    };
  if (repeat === null) return { stale: [], repeat: { step: 'removed', removed: await removeRepeat(tx, ctx, { ids }) } };
  return { stale: [] };
}
