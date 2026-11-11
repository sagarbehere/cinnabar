// [UI-102] The repeat builder (ADR 204 decision 14): opened by the repeat picker's *Custom…* in its place, its controls
// and phrase line kept here, read through core's model (`repeat-builder.ts`), set by the same command as the picker's
// phrases ([CMD-58]); *Back* returns to the picker. Its tasks are read again by the refresh while it is open (R-11).
import {
  anchorChoices, builderStart, builderTitle, controlsFor, decodedTasksOf, phraseOfControls, repeatOfControls, repeatPreview, repeatWarnings, subjectOfView,
  type CoreContext, type PlanContext, type RepeatControls, type Schema,
} from '@cinnabar/core';
import { formatDayDate } from '@cinnabar/ui/logic';
import { markRaw, type ComputedRef, type ShallowRef } from 'vue';
import type { QueueRun } from '../runner';
import type { Target } from '../target';
import type { AppState } from './app-state';
import type { OnRefresh } from './loading';

export interface RepeatBuilderDeps {
  onRefresh: OnRefresh;
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  weekStart: ComputedRef<number>;
  run: QueueRun;
  /** Back: the repeat picker again, for the same tasks. */
  openPicker: (kind: 'repeat', target: Target) => Promise<void>;
}

export function createRepeatBuilder(d: RepeatBuilderDeps) {
  const { state } = d;
  const plan = (): PlanContext => ({ clock: d.core.clock, weekStart: d.weekStart.value });

  /** *Custom…*: the builder in the picker's place, on what was typed there (else the current repeat, else the anchor's day). */
  function open(target: Target, typed: string) {
    const subjects = state.pickerRepeat;
    state.picker = null;
    state.repeatBuilder = { target, subjects: markRaw([...subjects]), ...builderStart(subjects, typed, plan()) };
  }

  /** A control changed: the phrase line says what they make (kept while they make none: Repeat waits). */
  function setControls(controls: RepeatControls) {
    const b = state.repeatBuilder;
    if (!b) return;
    b.controls = controls;
    b.text = phraseOfControls(controls, d.weekStart.value) ?? b.text;
  }

  /** The phrase line typed: the controls follow once it reads. */
  function setText(text: string) {
    const b = state.repeatBuilder;
    if (!b) return;
    b.text = text;
    const controls = controlsFor(b.subjects, text, plan());
    if (controls) b.controls = controls;
  }

  /** What the builder shows: its controls, the line the picker would show for its phrase, the warnings, and whether Repeat can run. */
  function props() {
    const b = state.repeatBuilder;
    if (!b) return null;
    const made = repeatOfControls(b.controls, d.weekStart.value);
    const preview = repeatPreview(b.subjects, b.text, plan(), (date) => formatDayDate(date, state.today));
    return {
      title: builderTitle(b.subjects), controls: b.controls, text: b.text, anchors: anchorChoices(b.subjects), weekStart: d.weekStart.value, today: state.today,
      problem: 'problem' in made ? made.problem : null, preview, warnings: repeatWarnings(b.controls, plan()),
      ready: !('problem' in made) && preview?.reads === true,
    };
  }

  /** *Repeat*: the phrase set on the tasks, as the picker sets one; nothing while it can't be. */
  function submit() {
    const b = state.repeatBuilder;
    if (!b || !props()?.ready) return undefined;
    state.repeatBuilder = null;
    return d.run('task.setRepeat', { phrase: b.text }, b.target);
  }

  /** *Back* (Esc): the picker again ([CMD-28]: the builder first, then the picker). */
  function back() {
    const b = state.repeatBuilder;
    if (!b) return undefined;
    state.repeatBuilder = null;
    return d.openPicker('repeat', b.target);
  }

  d.onRefresh(async () => {
    const b = state.repeatBuilder;
    const s = d.schema.value;
    if (b && s) b.subjects = markRaw((await decodedTasksOf(d.core, s, b.target.selection)).map(subjectOfView));
  });
  return { open, setControls, setText, props, submit, back };
}
