// The pickers (ADR 112): what each one lists, loaded when it opens and by the refresh while it is
// open (R-11), and what a pick runs: the command its kind names, on the target it was opened for (ADR 055, ADR 064).
import {
  DATE_FIELD_COMMANDS,
  dateEditValue,
  findProperty,
  moveToTargets,
  paletteTasks,
  parseValue,
  selectionSummary,
  type PropertyDef,
  type Schema,
} from '@cinnabar/core';
import { isDateField, type DateField, type PropId } from '@cinnabar/filter';
import type { PickValue } from '@cinnabar/ui/logic';
import { markRaw } from 'vue';
import type { Target } from '../target';
import type { PickerKind } from './app-state';
import {
  isDatePicker,
  pickerProps,
  propertyValueState,
  timeBoxAtOpening,
  type DatePick,
  type ListPicker,
  type OpenPicker,
  type PickerDeps,
  type PickOf,
} from './picker-props';
import { createRepeatBuilder } from './repeat-builder';
import { loadRepeatSubjects, pickRepeat } from './repeat-picker';
import { summaryFor } from './selection';

/** [UI-47] [CMD-21] What a date picked runs with: a clear, a date with its time only if one was typed or changed (Q-N, [CMD-57]), or a time (or none) alone ([DATA-47]). */
function datePickArgs(pick: DatePick): { date: string | null; time?: string | null } | { time: string | null } {
  if (pick.kind === 'clear') return { date: null };
  if (pick.kind === 'time') return { time: pick.time };
  return { date: pick.date, ...(pick.time === undefined ? {} : { time: pick.time }) };
}

/**
 * [CMD-51] The palette's pick, at its turn, on what it was opened for (ADR 055): a command, the editor left first unless
 * it stays; a view or a task, opened from outside the list (the editor, then a screen in its place, go first).
 */
function palettePick(d: PickerDeps, pick: PickOf['palette'], target: Target) {
  if (pick.kind === 'view') return d.openFromOutside(() => d.openView(pick.id), 'palette');
  if (pick.kind === 'task') return d.openFromOutside(() => d.openPicked(pick.id), 'palette');
  if (d.registry.get(pick.id)?.screen === 'stays') return d.runNow(pick.id, { target, by: 'palette' });
  return d.leaveEditor(() => d.runNow(pick.id, { target, by: 'palette' }));
}

/**
 * [PROP-20] [PROP-21] A property's value picked or typed: set on the property the picker shows, by its id, whichever
 * command opened it (`P`'s too: its property, or its key, could change while the picker is open; ADR 138, ADR 125).
 */
async function pickPropertyValue(d: PickerDeps, p: OpenPicker, prop: PropertyDef, pick: PickOf['property-value']) {
  if (pick.kind === 'option' && prop.type === 'multi_select')
    return d.run('task.setProperty', { id: prop.id, toggle: pick.id }, p.target); // [CMD-25]
  const next = valueOf(prop, pick);
  if (next === undefined) return;
  if (prop.type !== 'multi_select') d.state.picker = null; // a multi-select's picker stays open, its Clear too
  await d.run('task.setProperty', { id: prop.id, value: next }, p.target);
}

/**
 * [VIEW-05] [CMD-62] B-39: a new group typed in the sidebar-group picker: *New sidebar group* makes it, then the task's view
 * is pinned there or the target's view moved there, in one job (two undo steps).
 */
function inNewGroup(d: PickerDeps, p: OpenPicker, name: string, purpose: 'pin-group' | 'move-group') {
  return d.enqueue(async () => {
    const made = await d.runNowCreated('group.create', { args: { name }, target: p.target });
    if (made?.kind !== 'group') return;
    if (purpose === 'pin-group') await d.runNow('task.pinAsView', { args: { groupId: made.id }, target: p.target });
    else await d.runNow('view.moveToGroup', { args: { group: made.id }, target: p.target });
  }, 'A sidebar group made, then used');
}

/** What a pick in each picker runs. */
function pickHandlers(d: PickerDeps, custom: (target: Target, typed: string) => void) {
  const { state } = d;

  /**
   * R-161: what a pick in each picker runs, typed by that picker's kinds (`PickOf`): a picker without its entry, or without
   * kinds of its own, doesn't compile. Every one but the palette runs the command its kind names (ADR 064, ADR 138); a
   * sidebar group, Move to…, a tag's tasks, the theme and the home time zone close as they run it.
   */
  const byPicker: { [K in ListPicker]: (p: OpenPicker, pick: PickOf[K], schema: Schema) => unknown } = {
    palette: (p, pick) => {
      state.picker = null;
      const turn = () => palettePick(d, pick, p.target);
      // [CMD-64] a command that copies starts its copy while the pick is handled (ADR 144 Amendment 1), then runs as any pick
      const copying = pick.kind === 'command' ? d.pickCopying(pick.id, p.target, turn) : undefined;
      return copying ?? d.enqueue(turn, `Palette ${pick.kind}`);
    },
    // arch-exception(command-wrapper-action): a picker's handler (what its pick runs), not a store action a control could run itself
    tags: (p, pick) =>
      d.run('task.setTags', pick.kind === 'tag' ? { toggle: pick.tag } : { add: [...pick.tags] }, p.target), // [CMD-25] [CMD-34] for one task or several
    property: (p, pick, s) => {
      state.picker = propertyValueState(d, p.target, findProperty(s, pick.id, { flagged: false, hidden: false }), s); // as the schema shows it now
    },
    'property-value': (p, pick, s) => {
      const prop = p.property && findProperty(s, p.property, { flagged: false, hidden: false });
      return prop ? pickPropertyValue(d, p, prop, pick) : undefined;
    },
    'pin-group': (p, pick) =>
      closing(() =>
        pick.kind === 'new-group'
          ? inNewGroup(d, p, pick.name, 'pin-group')
          : d.run('task.pinAsView', { groupId: pick.id }, p.target),
      ),
    'move-group': (p, pick) =>
      closing(() =>
        pick.kind === 'new-group'
          ? inNewGroup(d, p, pick.name, 'move-group')
          : d.run('view.moveToGroup', { group: pick.id }, p.target),
      ),
    move: (p, to) =>
      closing(() =>
        d.run(
          'task.moveTo',
          to.kind === 'view' ? { view: to.id } : to.kind === 'top' ? { task: null } : { task: to.id },
          p.target,
        ),
      ),
    'show-tag': (p, pick) => closing(() => d.run('tag.show', { tag: pick.tag }, p.target)), // [CMD-35]
    theme: (p, pick) => closing(() => d.run('settings.setTheme', { theme: pick.theme }, p.target)), // [CMD-49]
    'home-zone': (p, pick) => closing(() => d.run('settings.setHomeTimeZone', { zone: pick.zone }, p.target)), // [DATA-42]
    'group-by': (p, pick) => closing(() => d.run('view.groupBy', { group_by: pick.group_by }, p.target)), // [UI-04] point 11
    'view-icon': (p, pick) => closing(() => d.run('view.setIcon', { icon: pick.icon }, p.target)), // [VIEW-01] ADR 228
    repeat: (p, pick) => pickRepeat(d, p.target, pick, custom), // [CMD-58]
  };
  /** [UI-47] A date picked or cleared, on the field the picker sets. */
  const datePick = (field: DateField, p: OpenPicker, pick: DatePick) =>
    closing(() => d.run(DATE_FIELD_COMMANDS[field].command, datePickArgs(pick), p.target));
  const closing = (run: () => unknown) => {
    state.picker = null;
    return run();
  };

  return { byPicker, datePick };
}

/**
 * [PROP-20] [PROP-21] The value a pick sets on a property, by its type's one reader; undefined when typed text isn't one. A date
 * picked alone keeps each task's own time; with a time, or a time alone, it is an edit each task's value is made from (D123).
 */
function valueOf(prop: PropertyDef, pick: PickOf['property-value']): unknown {
  switch (pick.kind) {
    case 'clear':
      return null;
    case 'option':
      return pick.id;
    case 'date':
      return pick.time === undefined ? pick.date : dateEditValue({ date: pick.date, time: pick.time });
    case 'time':
      return dateEditValue({ time: pick.time });
    case 'set':
      return parseValue(prop, pick.text);
  }
}

/** The lists a picker reads from storage. */
function pickerLoads(d: PickerDeps) {
  const { state } = d;

  /** R-11 The tasks and views a picker lists ([CMD-31], [CMD-11]): loaded when it opens and by the refresh while it's open (ADR 057). */
  async function loadPickerLists(kind: PickerKind, target: Target) {
    // B-87: raw (app-state.ts)
    if (kind === 'palette') state.pickerTasks = markRaw(await paletteTasks(d.core));
    else if (kind === 'move') {
      const { tasks, views } = await moveToTargets(d.context(target));
      state.pickerTasks = markRaw(tasks);
      state.pickerViews = markRaw(views);
    } else if (kind === 'tags' || kind === 'property-value') await loadEvery(target);
    else if (kind === 'repeat' && d.schema.value) await loadRepeatSubjects(d, target, d.schema.value); // [UI-102]
  }
  /**
   * [CMD-25] [CMD-34] R-319: what every task it acts on has, read from storage, not from the rows the list has loaded;
   * R-342: the selection's summary when it was read for these tasks (10,000 of them decoded again was about 310 ms of
   * the picker's opening at 4 times slower).
   */
  async function loadEvery(target: Target) {
    const s = d.schema.value;
    if (s)
      state.pickerEvery = markRaw(
        (summaryFor(state, target.selection) ?? (await selectionSummary(d.core, s, target.selection))).every,
      );
  }

  return loadPickerLists;
}

export function createPickers(d: PickerDeps) {
  const { state } = d;
  const builder = createRepeatBuilder(d); // [UI-102]
  const pick_ = pickHandlers(d, builder.open);
  const loadPickerLists = pickerLoads(d);

  /**
   * Opens a picker for a target: what is picked acts on it (ADR 055). [UI-88] It is drawn first and its lists load
   * after (the iPhone check's I1): its field takes the focus within the tap, which iOS needs to raise the keyboard, not
   * after a read's round trip to the storage worker, outside the tap. Another picker's lists aren't shown meanwhile, and
   * a return pressed while they load waits for them (`pickerLoading`, D87).
   */
  async function openPicker(kind: PickerKind, target: Target, how: { property?: PropId } = {}) {
    const s = d.schema.value;
    let picker: OpenPicker;
    if (isDateField(kind)) {
      if (!s) throw new Error('A date’s picker was opened before the first refresh.'); // its time box is read now (R-387), before any state changes
      picker = { kind, target, timeBox: timeBoxAtOpening(d, kind, target.selection, s) };
    } else if (kind === 'property-value') {
      if (!s) throw new Error('A property’s picker was opened before the first refresh.'); // a date property's box is read now, as a date's
      picker = propertyValueState(
        d,
        target,
        how.property === undefined ? undefined : findProperty(s, how.property, { flagged: false, hidden: false }),
        s,
      );
    } else picker = { kind, target };
    state.pickerTasks = [];
    state.pickerViews = [];
    state.pickerEvery = null;
    state.pickerRepeat = [];
    state.pickerLoading = true;
    state.picker = picker;
    try {
      await loadPickerLists(kind, target);
      if (kind === 'tags' || kind === 'show-tag') await d.loadTags(); // [CMD-34] [CMD-35]
    } finally {
      state.pickerLoading = false; // a failed load is the queue's to report; the picker shows what it has
    }
  }

  /**
   * R-161: a pick from the open picker's list. The dialog hands back the `PickValue` an item of that picker was made with, so
   * each case reads it as that picker's kinds (`PickOf`): the one place the open picker and its pick are joined, one case per picker.
   */
  async function onPick(value: PickValue) {
    const p = state.picker;
    const s = d.schema.value;
    if (!p || !s) return;
    if (isDatePicker(p)) return pick_.datePick(p.kind, p, value as DatePick);
    // The one join: an item of the open picker's list was made with that picker's kinds (`byPicker` is typed by them).
    return (pick_.byPicker[p.kind] as (p: OpenPicker, pick: PickValue, schema: Schema) => unknown)(p, value, s);
  }

  /** A command's picker, whose kind names what its pick runs (ADR 064); a property's id goes straight to its values. */
  function openFor(kind: PickerKind, target: Target, property?: PropId) {
    return kind === 'property' && property
      ? openPicker('property-value', target, { property })
      : openPicker(kind, target);
  }

  d.onRefresh('the picker', async () => {
    if (state.picker) await loadPickerLists(state.picker.kind, state.picker.target);
  });
  /** The open picker's props, and whether its lists are still loading (D87). */
  const shownPicker = () => {
    const props = pickerProps(d);
    return props && { ...props, loading: state.pickerLoading };
  };
  return { openPicker, openFor, pickerProps: shownPicker, onPick, repeatBuilder: builder };
}
