// [AGENT-14] [AGENT-41] ADR 250 decision 4: `rename_tag`, `delete_tag`, `update_property`, each through the operation
// Settings runs. A merge and a deletion are choices the model makes by calling again; a select's options change as
// additions, relabellings and an order, made into the new list from the options stored in the step's turn.
import { typeLabel } from '@cinnabar/filter';
import type { AgentStep } from '../../commands/describe-step';
import { tagStepCount } from '../../commands/step-events';
import type { CoreContext } from '../../context';
import { updateProperty } from '../../operations/properties';
import { deleteTag, renameTag } from '../../operations/tags';
import { plural } from '../../plural';
import { findProperty, type Schema } from '../../query';
import { tasksWithTag, viewsMentioningTag } from '../../tags';
import { normalizeTagOrThrow } from '../../task-tags';
import type { Tx } from '../../tx';
import { refused, type StepRefusal } from '../checks';

/** [AGENT-14] `rename_tag`'s input. */
export interface RenameTagInput {
  from: string;
  to: string;
  merge?: boolean | undefined;
}

/** [AGENT-41] `delete_tag`'s input. */
export interface DeleteTagInput {
  tag: string;
  confirm?: boolean | undefined;
}

/** [AGENT-41] `update_property`'s input: a select's options changed, never given whole. */
export interface UpdatePropertyInput {
  id: string;
  add?: readonly string[] | undefined;
  relabel?: readonly { id: string; label: string }[] | undefined;
  order?: readonly string[] | undefined;
}

/** [AGENT-14] [AGENT-41] A tag no task has, the Trash's included (as stored, its case too): nothing to rename or delete. */
async function noSuchTag(ctx: CoreContext, tag: string): Promise<StepRefusal | null> {
  return (await tasksWithTag(ctx, tag)).length
    ? null
    : refused('input', `No task has #${tag}: list_tags lists the tags.`);
}

/** [AGENT-14] [UI-65] `rename_tag`'s step: on every task that has it; into a tag some task has, only with `merge`. */
export async function renameTagStep(
  tx: Tx,
  ctx: CoreContext,
  _schema: Schema,
  input: RenameTagInput,
): Promise<AgentStep | StepRefusal> {
  const to = normalizeTagOrThrow(input.to);
  const none = await noSuchTag(ctx, input.from);
  if (none) return none;
  const tasks = await tagStepCount(ctx, input.from);
  const r = await renameTag(tx, ctx, input);
  if ('needsConfirmation' in r) {
    const { into, tasks: on } = r.needsConfirmation;
    return refused(
      'choice',
      `#${into} is already on ${plural(on, 'task', 'tasks')}. Call rename_tag again with merge: true to merge #${input.from} into it.`,
    );
  }
  return { kind: 'renamedTag', from: input.from, to, tasks };
}

/** [AGENT-41] [UI-65] `delete_tag`'s step: off every task that has it, only with `confirm`. */
export async function deleteTagStep(
  tx: Tx,
  ctx: CoreContext,
  _schema: Schema,
  input: DeleteTagInput,
): Promise<AgentStep | StepRefusal> {
  const none = await noSuchTag(ctx, input.tag);
  if (none) return none;
  const tasks = await tagStepCount(ctx, input.tag);
  if (input.confirm !== true) {
    const views = (await viewsMentioningTag(ctx, input.tag)).length;
    return refused(
      'choice',
      `#${input.tag} is on ${plural(tasks, 'task', 'tasks')} and named by ${plural(views, 'view', 'views')}, which keep naming it. Call delete_tag again with confirm: true to take it off those tasks.`,
    );
  }
  await deleteTag(tx, ctx, { tag: input.tag });
  return { kind: 'deletedTag', tag: input.tag, tasks };
}

/** [AGENT-41] The new option list: the stored one relabelled, put in `order`, and `add`'s labels at the end; or why not. */
function optionsAfter(
  stored: readonly { id: string; label: string; color?: string | undefined }[],
  input: UpdatePropertyInput,
): { id?: string; label: string; color?: string }[] | string {
  const byId = new Map(stored.map((o) => [o.id, { ...o }]));
  for (const { id, label } of input.relabel ?? []) {
    const o = byId.get(id);
    if (!o) return `There is no option ${id}: list_properties lists each one’s id.`;
    o.label = label;
  }
  const order = input.order ?? stored.map((o) => o.id);
  if (order.length !== stored.length || new Set(order).size !== order.length || order.some((id) => !byId.has(id)))
    return 'Give order as every option’s id, each once, as list_properties lists them.';
  const kept = order.map((id) => byId.get(id) as { id: string; label: string; color?: string });
  return [
    ...kept.map(({ id, label, color }) => ({ id, label, ...(color ? { color } : {}) })),
    ...(input.add ?? []).map((label) => ({ label })),
  ];
}

/** [AGENT-41] [PROP-26] `update_property`'s step: a select's options changed, checked as Settings → Properties' save. */
export async function updatePropertyStep(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: UpdatePropertyInput,
): Promise<AgentStep | StepRefusal> {
  const p = findProperty(schema, input.id, { flagged: true, hidden: false }); // as list_properties lists them
  if (!p) return refused('input', `There is no property ${input.id}: list_properties gives each one’s id.`);
  if (p.type !== 'select' && p.type !== 'multi_select')
    return refused(
      'input',
      `update_property changes a select’s options only; ${p.key} is a ${typeLabel(p.type, 'hint')} property.`,
    );
  if (input.add === undefined && input.relabel === undefined && input.order === undefined)
    return refused('input', 'Give update_property options to add, relabel or order.');
  const options = optionsAfter(p.options, input);
  if (typeof options === 'string') return refused('input', options);
  await updateProperty(tx, ctx, schema, { id: p.id, edit: { options } });
  return { kind: 'propertyEdited' };
}
