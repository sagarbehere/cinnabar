// ADR 250 decisions 5 and 14, ADR 229: what an agent's step says, in the app's words. The step's label (what its undo
// list keeps) and the toast the app would show for the same change, made from the same labels and events the app's
// commands make (`step-events.ts`) and worded by the one chooser of a toast's words (`toastFor`).
import type { ViewApplyResult } from '../into-view';
import type { CoreContext } from '../context';
import type { Schema } from '../query';
import type { Skipped } from '../operations/repeats';
import type { RepeatOutcome } from '../operations/if-unchanged';
import type { Reopened } from '../reopened-series';
import type { DeepReadonly } from '../commit-hook';
import type { ChangeSet } from '../tx';
import type { View } from '../views';
import type { CommandEvent } from './registry';
import {
  ALREADY_THERE,
  completedLabel,
  DELETE_VIEW_LABEL,
  deletedTagLabel,
  EDIT_PROPERTY_LABEL,
  movedToText,
  NEW_VIEW_LABEL,
  renamedTagLabel,
  restoredLabel,
  viewEditLabel,
  completionSeriesEvent,
  createdNote,
  deletedLabel,
  editedLabel,
  fieldStepLabel,
  movedToViewLabel,
  newTaskLabel,
  removedRepeatLabel,
  reopenedLabel,
  seriesStepEvent,
  SET_REPEAT_LABEL,
  skippedLabel,
  wentTo,
} from './step-events';
import { stepChangesText } from './step-words';
import { toastFor, type CommandToast } from './toasts';
import { toastWordsFor, type ToastWords } from './toast-words';
import type { UndoEntry } from './undo';

/** [AGENT-24] A step of the agent's write tools (but `undo`, 4i's), with what its operation returned and what its words need. */
export type AgentStep =
  /** `create_task`: the task made, where it was added (a view that couldn't hold it sends it elsewhere), its repeat. */
  | {
      kind: 'created';
      id: string;
      title: string;
      inboxInstead: boolean;
      repeat?: string | undefined;
      view?: View | undefined;
    }
  /** `update_task` without a repeat: the tasks and the fields it set (as `update_task` names them). */
  | { kind: 'changed'; ids: readonly string[]; fields: readonly string[]; titles: readonly string[] }
  /** `move_task`. */
  | { kind: 'moved'; ids: readonly string[] }
  /** `update_task` with a repeat, set or removed. */
  | { kind: 'repeat'; outcome: RepeatOutcome }
  /** `move_to_view`, its plan's results (a question is answered before any step). */
  | { kind: 'movedToView'; ids: readonly string[]; moved: { viewName: string; results: ViewApplyResult[] } }
  | { kind: 'completed'; ids: readonly string[] }
  | { kind: 'reopened'; reopened: readonly Reopened[]; titles: readonly string[] }
  | { kind: 'skipped'; skipped: readonly Skipped[] }
  | { kind: 'deleted'; gone: { deleted: readonly string[]; subtasks: number; repeating: number } }
  /** `restore_task`: its title as the schema read before the step knows it. */
  | { kind: 'restored'; title: string }
  /** `rename_tag`, `delete_tag`: how many live tasks had the tag before the step (`tagStepCount`). */
  | { kind: 'renamedTag'; from: string; to: string; tasks: number }
  | { kind: 'deletedTag'; tag: string; tasks: number }
  /** `create_view`, `update_view` (its fields set; its section moved), `delete_view`. */
  | { kind: 'viewCreated'; id: string }
  | { kind: 'viewEdited'; view: string; set: Readonly<Record<string, unknown>> }
  | { kind: 'viewMoved'; view: string; group: string | null; groups: readonly { id: string; name: string }[] }
  | { kind: 'viewDeleted' }
  /** `update_property`: a select's options added, relabelled or reordered. */
  | { kind: 'propertyEdited' };

/** [AGENT-24] A step's words: its label, and the toast the app shows for the same change (none when it shows none). */
export interface StepWords {
  label: string;
  toast: CommandToast | null;
}

/**
 * A step's label, and its events after `undoable`'s, made once the handle is known (none: it wrote nothing) and the step
 * committed: an event may read what the step stored (where a new task went), the label never.
 */
interface Labelled {
  label: string;
  after: (handle: UndoEntry | undefined) => (CommandEvent | undefined)[] | Promise<(CommandEvent | undefined)[]>;
}

/** What a kind's words read: the core and the schema read before the step, its set, the toasts' words. */
interface Reading {
  core: CoreContext;
  schema: Schema;
  set: DeepReadonly<ChangeSet>;
  words: ToastWords;
}

type Kind<K extends AgentStep['kind']> = Extract<AgentStep, { kind: K }>;
/** A series step's event, once it wrote something (`seriesStepEvent`'s rule). */
const series = (step: Parameters<typeof seriesStepEvent>[0]) => (h: UndoEntry | undefined) => [
  seriesStepEvent(step, h !== undefined),
];

/** [CMD-20] [CMD-60] ADR 229 decision 5: a new task's label, and its event with its note. */
function created(step: Kind<'created'>, r: Reading): Labelled {
  const label = newTaskLabel(r.set, step.id, step.title);
  return {
    label,
    after: async () => {
      const went = step.inboxInstead // where the stored task went: read once it is stored
        ? { name: await wentTo(r.core, r.schema, step.id, step.view), from: step.view?.name }
        : undefined;
      const note = createdNote({ label, wentTo: went, repeat: step.repeat });
      return [{ type: 'created', kind: 'task', id: step.id, ...(note === undefined ? {} : { note }) }];
    },
  };
}

/** [DROP-09] A move to a view: the series a completion moved, then its plan's words, as `task.moveTo` says it. */
function movedToView(step: Kind<'movedToView'>, r: Reading): Labelled {
  const { moved, ids } = step;
  const label = stepChangesText(r.set, ids, r.words) ?? movedToViewLabel(moved, r.words);
  return { label, after: (h) => [completionSeriesEvent(r.set, ids, h), { type: 'drop', ...moved }] };
}

/** [CMD-26] [UI-104] A completion: its tasks, then how a series moved. */
function completed(step: Kind<'completed'>, r: Reading): Labelled {
  const label = completedLabel(r.set, step.ids, r.words.titleOf);
  return { label, after: (h) => [completionSeriesEvent(r.set, step.ids, h)] };
}

/** A step the app names by its label alone. */
const named = (label: string): Labelled => ({ label, after: () => [] });

/** Each kind's label and events, as the command that makes the same change makes them. */
const KINDS: { [K in AgentStep['kind']]: (step: Kind<K>, r: Reading) => Labelled | Promise<Labelled> } = {
  created,
  changed: (step, r) => ({
    label:
      stepChangesText(r.set, step.ids, r.words) ??
      (step.fields.length === 1 ? fieldStepLabel(step.fields[0] as string, r.words.nameOf) : editedLabel(step.titles)),
    after: () => [],
  }),
  moved: (step, r) => ({
    label: stepChangesText(r.set, step.ids, r.words) ?? 'Moved',
    after: (h) => (h ? [] : [{ type: 'unchanged', message: ALREADY_THERE }]),
  }),
  repeat: ({ outcome }) => ({
    label: outcome.step === 'set' ? SET_REPEAT_LABEL : removedRepeatLabel(outcome.removed.length),
    after: series(outcome),
  }),
  movedToView,
  completed,
  reopened: (step) => {
    const label = reopenedLabel(step.titles);
    return { label, after: series({ step: 'reopened', label, reopened: [...step.reopened] }) };
  },
  skipped: (step) => ({ label: skippedLabel(step.skipped), after: series({ step: 'skipped', skipped: step.skipped }) }),
  deleted: ({ gone }, r) => {
    const label = deletedLabel(gone, r.words.titleOf);
    return {
      label,
      after: series({ step: 'deleted', label, deleted: gone.deleted.length, repeating: gone.repeating }),
    };
  },
  restored: ({ title }) => named(restoredLabel(title)),
  renamedTag: ({ from, to, tasks }) => named(renamedTagLabel(from, to, tasks)),
  deletedTag: ({ tag, tasks }) => named(deletedTagLabel(tag, tasks)),
  viewCreated: ({ id }) => ({ label: NEW_VIEW_LABEL, after: () => [{ type: 'created', kind: 'view', id }] }),
  viewEdited: ({ view, set }, r) => named(viewEditLabel(view, set, r.schema.filter)),
  viewMoved: ({ view, group, groups }) => named(movedToText(view, group, groups)),
  viewDeleted: () => named(DELETE_VIEW_LABEL),
  propertyEdited: () => named(EDIT_PROPERTY_LABEL),
};

/** [AGENT-24] [AGENT-27] A step's label, and its toast once the step has committed (`set` as committed). */
export interface LabelledStep {
  label: string;
  toast: (set: ChangeSet) => Promise<CommandToast | null>;
}

/**
 * [AGENT-24] [AGENT-27] An agent's step's label, from its kind, what its operation returned and what it is about to write
 * (`set`, as a commit hook sees it): what its undo list keeps, made before the commit. Its toast is made after the commit,
 * from the same words and label: what the app's command shows for the same change. Its handle is the step itself
 * (`{ label, set }`) once it wrote something: the toast's words never read it, and no app's undo stack holds it.
 */
export async function describeLabel(
  core: CoreContext,
  schema: Schema,
  step: AgentStep,
  set: DeepReadonly<ChangeSet>,
): Promise<LabelledStep> {
  const words = toastWordsFor(core.clock, schema);
  const kind = KINDS[step.kind] as (step: AgentStep, r: Reading) => Labelled | Promise<Labelled>;
  const { label, after } = await kind(step, { core, schema, set, words });
  return {
    label,
    toast: async (committed) => {
      const handle = committed.forward.length > 0 ? { label, set: committed } : undefined; // as `UndoStack.push` records
      const events = [
        ...(handle ? [{ type: 'undoable', label } as const] : []),
        ...(await after(handle)).filter((e): e is CommandEvent => e !== undefined),
      ];
      return toastFor(events, words);
    },
  };
}

/** [AGENT-24] An agent's step in the app's words, once it committed: its label and the toast (`describeLabel`). */
export async function describeStep(
  core: CoreContext,
  schema: Schema,
  step: AgentStep,
  set: ChangeSet,
): Promise<StepWords> {
  const { label, toast } = await describeLabel(core, schema, step, set);
  return { label, toast: await toast(set) };
}
