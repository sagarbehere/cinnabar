// [UI-102] The repeat picker (ADR 204 decisions 12 and 13): what it lists and says for the tasks it was opened for, read
// as `tasks_v` reads them when it opens and by the refresh while it is open (R-11), and what a pick runs ([CMD-58]).
import {
  CUSTOM_REPEAT,
  currentRepeat,
  offeredOf,
  repeatLabel,
  repeatPreview,
  repeatSuggestions,
  repeatTitle,
  repeatSubjectsOf,
  skipHint,
  UNREADABLE_REPEAT,
  type CommandContext,
  type CommandRegistry,
  type CoreContext,
  type PlanContext,
  type Schema,
  type Weekdays,
} from '@cinnabar/core';
import { type PickerItem, type PickValue } from '@cinnabar/ui/logic';
import { markRaw, type ComputedRef } from 'vue';
import type { QueueRun } from '../runner';
import type { Target } from '../target';
import type { AppState } from './app-state';

/** What the repeat picker reads and runs: the part of the pickers' deps (`PickerDeps`) it needs. */
interface PickerDeps {
  state: AppState;
  core: CoreContext;
  weekStart: ComputedRef<number>;
  workdays: ComputedRef<Weekdays>;
  registry: CommandRegistry;
  context: (target: Target) => CommandContext;
  titleOf: (id: string) => string;
  run: QueueRun;
}

/** What the repeat picker's items pick (R-161). */
export type RepeatPick = Extract<PickValue, { kind: 'repeat' | 'keep-repeat' | 'custom-repeat' | 'command' }>;
type RepeatPickCommand = Extract<RepeatPick, { kind: 'command' }>['id'];

const PLACEHOLDER = 'every mon, every 2 weeks, every month on the 1st…';

/** [UI-102] The tasks it acts on, read now (R-11): what it suggests and previews from. */
export async function loadRepeatSubjects(d: PickerDeps, target: Target, schema: Schema): Promise<void> {
  d.state.pickerRepeat = markRaw(await repeatSubjectsOf(d.core, schema, target.selection)); // R-424: in the selection's order
}

/** [UI-102] The picker: its title, the list with the line empty or typed in, and the tinted line above it. */
export function repeatPicker(d: PickerDeps, target: Target) {
  const subjects = d.state.pickerRepeat;
  // While its tasks load (D87) it says nothing about them: no title of 0 tasks, no rows, no line (review F4 of 0ae67ff)
  if (d.state.pickerLoading)
    return {
      title: d.titleOf('task.setRepeat'),
      placeholder: PLACEHOLDER,
      items: [],
      search: () => [],
      preview: () => null,
    };
  const plan: PlanContext = { clock: d.core.clock, weekStart: d.weekStart.value, workdays: d.workdays.value };
  const empty = (): PickerItem<RepeatPick>[] => {
    const current = currentRepeat(subjects, plan.workdays);
    const currentRow: PickerItem<RepeatPick>[] =
      current === null
        ? []
        : current === 'unreadable'
          ? [{ note: true, label: UNREADABLE_REPEAT }]
          : [{ pick: { kind: 'keep-repeat' }, label: repeatLabel(current), checked: true, hint: 'current' }];
    const suggested = repeatSuggestions(subjects, plan)
      .filter((p) => p !== current)
      .map((phrase): PickerItem<RepeatPick> => ({ pick: { kind: 'repeat', phrase }, label: repeatLabel(phrase) }));
    // then *Skip this one* (with its next date) and *Remove repeat*, each while its command is offered (B-36)
    const ids = d.registry.available(d.context(target)).map((c) => c.id);
    const row = (id: RepeatPickCommand, hint?: string): PickerItem<RepeatPick> => ({
      pick: { kind: 'command', id },
      label: d.titleOf(id),
      ...(hint ? { hint } : {}),
    });
    const actions = [
      ...offeredOf(ids, ['task.skipOccurrence']).map((id) => row(id, skipHint(subjects, plan))),
      ...offeredOf(ids, ['task.removeRepeat']).map((id) => row(id)),
    ];
    return [...currentRow, ...suggested, custom(''), ...actions];
  };
  const preview = (q: string) => repeatPreview(subjects, q, plan);
  /** *Custom…*: the builder, on what was typed ([UI-102]). */
  const custom = (phrase: string): PickerItem<RepeatPick> => ({
    pick: { kind: 'custom-repeat', phrase },
    label: CUSTOM_REPEAT,
    ...(phrase.trim() ? {} : { hint: 'any rule' }),
  });
  return {
    title: repeatTitle(subjects),
    placeholder: PLACEHOLDER,
    items: [],
    // While something is typed, the phrase it reads as, highlighted: Enter sets it ([UI-102])
    search: (q: string): PickerItem<RepeatPick>[] => {
      if (!q.trim()) return empty();
      const read = preview(q);
      return [...(read?.reads ? [{ pick: { kind: 'repeat' as const, phrase: q }, label: read.label }] : []), custom(q)];
    },
    preview: (q: string) => {
      const read = preview(q);
      return read && { lines: read.lines, muted: !read.reads };
    },
  };
}

/** [CMD-58] A pick: the current repeat closes the picker, writing nothing (ADR 204 decision 13); a phrase sets it; *Custom…* opens the builder; Skip and Remove run. */
export function pickRepeat(
  d: PickerDeps,
  target: Target,
  pick: RepeatPick,
  custom: (target: Target, typed: string) => void,
): unknown {
  if (pick.kind === 'custom-repeat') return custom(target, pick.phrase); // the builder in its place
  d.state.picker = null;
  if (pick.kind === 'keep-repeat') return undefined;
  if (pick.kind === 'repeat') return d.run('task.setRepeat', { phrase: pick.phrase }, target);
  return d.run(pick.id, undefined, target);
}
