// [AGENT-40] [AGENT-13] [AGENT-23] ADR 250 decisions 4 and 17: `create_view`, `update_view`, `delete_view`. A view's
// fields come as `list_views` lists them: the filter as text, read by `query`'s parser; every other field taken only when
// the app's reader for it reads it back as given, so nothing is stored that the app would read as something else. The
// write then checks what the view editor's Save checks. A section moves in a call of its own.
import { parseFilter } from '@cinnabar/filter';
import type { AgentStep } from '../../commands/describe-step';
import type { CoreContext } from '../../context';
import { sameJson } from '../../json';
import { updateViewIfUnchanged } from '../../operations/if-unchanged';
import { createView, deleteView, moveViewToGroup } from '../../operations/views';
import type { Schema } from '../../query';
import type { Tx } from '../../tx';
import { getView, loadSidebarGroups, viewAsStored, viewInputOf, type ViewEdit, type ViewInput } from '../../views';
import { isRefusal, refused, type StepRefusal } from '../checks';
import { viewSection } from '../reads';
import { STALE_TEXT } from '../words';

/** [AGENT-40] A view's fields as `list_views` lists them, each optional; the filter as text. */
interface ViewFieldsInput {
  name?: string | undefined;
  filter?: string | undefined;
  icon?: string | null | undefined;
  pinned?: boolean | undefined;
  sort?: unknown;
  group_by?: unknown;
  hierarchy_mode?: 'context' | 'flat' | undefined;
  chips?: 'default' | 'chosen' | undefined;
  chip_props?: readonly string[] | undefined;
  drop_rules?: readonly unknown[] | undefined;
  layout_opts?: Readonly<Record<string, unknown>> | undefined;
}

/** [AGENT-40] [AGENT-13] `create_view`'s input: a name and a filter at least; unpinned unless asked; a section by id. */
export interface CreateViewInput extends ViewFieldsInput {
  name: string;
  filter: string;
  section?: string | null | undefined;
}

/** [AGENT-40] [AGENT-23] `update_view`'s input: the fields set with what was read for each, or a section alone. */
export interface UpdateViewInput extends ViewFieldsInput {
  id: string;
  section?: string | null | undefined;
  expected?: Readonly<Record<string, unknown>> | undefined;
}

/** `delete_view`'s input. */
export interface DeleteViewInput {
  id: string;
}

const FIELDS = [
  'name',
  'filter',
  'icon',
  'pinned',
  'sort',
  'group_by',
  'hierarchy_mode',
  'chips',
  'chip_props',
  'drop_rules',
  'layout_opts',
] as const satisfies readonly (keyof ViewFieldsInput & keyof ViewEdit)[];

/**
 * [AGENT-40] The fields given, as a view's edit: the filter parsed as `query` parses it; every other field kept only when
 * the readers every editor starts from (`viewInputOf`) read it back as given. Or the first that doesn't read.
 */
function readFields(schema: Schema, input: ViewFieldsInput): Partial<ViewEdit> | StepRefusal {
  const given = Object.fromEntries(FIELDS.flatMap((f) => (input[f] === undefined ? [] : [[f, input[f]]])));
  const { filter: text, ...rest } = given as Partial<Record<(typeof FIELDS)[number], unknown>>;
  const out: Record<string, unknown> = { ...rest };
  if (typeof text === 'string') {
    const parsed = parseFilter(text, schema.filter);
    if (!parsed.ok)
      return refused(
        'input',
        `The filter doesn’t read: ${parsed.error.message} (line ${parsed.error.line}, column ${parsed.error.column}).`,
      );
    out.filter = parsed.filter;
  }
  const read = viewInputOf(
    viewAsStored({ name: 'view', filter: { all: [] }, ...rest } as ViewInput),
    schema.filter,
  ) as unknown as Record<string, unknown>;
  const unread = Object.keys(rest).find((f) => f !== 'name' && !sameJson(read[f], rest[f as keyof typeof rest]));
  if (unread !== undefined)
    return refused('input', `That ${unread} isn’t one the app reads as given: give it as list_views lists one.`);
  return out as Partial<ViewEdit>;
}

/** [AGENT-40] [AGENT-13] `create_view`'s step: made as the view editor's Save makes one, unpinned unless asked. */
export async function createViewStep(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: CreateViewInput,
): Promise<AgentStep | StepRefusal> {
  const view = readFields(schema, input);
  if (isRefusal(view)) return view;
  const id = await createView(tx, ctx, schema, {
    ...(view as ViewInput),
    sidebar_group_id: input.section ?? null,
    pinned: input.pinned ?? false,
  });
  return { kind: 'viewCreated', id };
}

/**
 * [AGENT-40] [AGENT-23] `update_view`'s step: the fields set if each still reads as it was read; or the view moved to a
 * section, alone in its call, if it is still in the one read.
 */
export async function updateViewStep(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: UpdateViewInput,
): Promise<AgentStep | StepRefusal> {
  const { id, section, expected = {} } = input;
  const view = await getView(ctx, id);
  if (section !== undefined) return moveSection(tx, ctx, { id, name: view.name, section, input, expected });
  const set = readFields(schema, input);
  if (isRefusal(set)) return set;
  if (!Object.keys(set).length) return refused('input', 'Give update_view a field to set.');
  const stale = await updateViewIfUnchanged(tx, ctx, schema, { id, set, expected });
  if (stale.length) return refused('stale', STALE_TEXT, { stale });
  return { kind: 'viewEdited', view: view.name, set };
}

/** [AGENT-40] A view moved to a section in a call of its own, checked against the section `list_views` gave. */
async function moveSection(
  tx: Tx,
  ctx: CoreContext,
  o: {
    id: string;
    name: string;
    section: string | null;
    input: ViewFieldsInput;
    expected: Readonly<Record<string, unknown>>;
  },
): Promise<AgentStep | StepRefusal> {
  if (FIELDS.some((f) => o.input[f] !== undefined))
    return refused('input', 'Move a view to a section in a call of its own, without other fields.');
  if (Object.keys(o.expected).join() !== 'section')
    return refused('input', 'Moving a view to a section needs the section you read for it in expected, alone.');
  const now = await viewSection(ctx, o.id);
  if (now !== o.expected.section)
    return refused('stale', STALE_TEXT, { stale: [{ id: o.id, field: 'section', current: now }] });
  await moveViewToGroup(tx, ctx, { id: o.id, group: o.section });
  return { kind: 'viewMoved', view: o.name, group: o.section, groups: await loadSidebarGroups(ctx) };
}

/** [AGENT-40] [VIEW-02] `delete_view`'s step: deleted as the app deletes a view, a built-in one too. */
export async function deleteViewStep(
  tx: Tx,
  ctx: CoreContext,
  _schema: Schema,
  input: DeleteViewInput,
): Promise<AgentStep | StepRefusal> {
  await deleteView(tx, ctx, { id: input.id });
  return { kind: 'viewDeleted' };
}
