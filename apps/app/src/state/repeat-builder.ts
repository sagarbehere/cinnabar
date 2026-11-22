// [UI-102] The repeat builder (ADR 204 decision 14): opened by the repeat picker's *Custom…* in its place, its controls
// and phrase line kept here, read through core's model (`repeat-builder.ts`), set by the same command as the picker's
// phrases ([CMD-58]); *Back* returns to the picker. Its tasks are read again by the refresh while it is open (R-11).
import {
  anchorChoices,
  builderStart,
  builderTitle,
  controlsFor,
  phraseOfControls,
  repeatOfControls,
  repeatPreview,
  repeatSubjectsOf,
  repeatWarnings,
  type CoreContext,
  type PlanContext,
  type RepeatControls,
  type Schema,
  type Weekdays,
} from '@cinnabar/core';
import { markRaw, type ComputedRef, type ShallowRef } from 'vue';
import type { QueueRun } from '../runner';
import type { Target } from '../target';
import type { AppState } from './app-state';
import type { OnRefresh } from './loading';
import { builderBack } from './overlays';

export interface RepeatBuilderDeps {
  onRefresh: OnRefresh;
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  weekStart: ComputedRef<number>;
  workdays: ComputedRef<Weekdays>;
  run: QueueRun;
}

export function createRepeatBuilder(d: RepeatBuilderDeps) {
  const { state } = d;
  const plan = (): PlanContext => ({ clock: d.core.clock, weekStart: d.weekStart.value, workdays: d.workdays.value });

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
    b.text = phraseOfControls(controls, plan()) ?? b.text;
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
    const made = repeatOfControls(b.controls, plan());
    const preview = repeatPreview(b.subjects, b.text, plan());
    return {
      title: builderTitle(b.subjects),
      controls: b.controls,
      text: b.text,
      anchors: anchorChoices(b.subjects, b.controls.anchor),
      weekStart: d.weekStart.value,
      today: state.today,
      problem: 'problem' in made ? made.problem : null,
      preview,
      warnings: repeatWarnings(b.controls, plan()),
      ready: !('problem' in made) && preview?.reads === true,
      finger: state.finger,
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
  const back = () => builderBack(state);

  d.onRefresh('the repeat builder', async () => {
    const b = state.repeatBuilder;
    const s = d.schema.value;
    if (b && s) b.subjects = markRaw(await repeatSubjectsOf(d.core, s, b.target.selection)); // R-424
  });
  return { open, setControls, setText, props, submit, back };
}
