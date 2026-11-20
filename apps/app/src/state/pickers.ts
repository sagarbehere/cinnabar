// The pickers (ADR 112): what each one lists, loaded when it opens and by the refresh while it is
// open (R-11), and what a pick runs: the command its kind names, on the target it was opened for (ADR 055, ADR 064).
import { dateEditValue, DATE_FIELD_COMMANDS, isTimeAlone, ownTimeOf, type ShownField, DURATION_EXAMPLE, findProperty, groupingOf, moveToTargets, ownTimeZoneElsewhere, paletteTasks, parseDateInput, parseDateTimeInput, selectionSummary, parseValue, SAVED_VIEWS, type CommandContext, type CommandRegistry, type CoreContext, type PropertyDef, type Schema, type DecodedTask, type SelectionSummary, type TimeFormat, type Weekdays } from '@cinnabar/core';
import { builtinName, formatDayDate, isDateField, startOfNextWeek, typeLabel, type DateField, type PropId } from '@cinnabar/filter';
import { formatDayDateTime, formatTimeOfDay, groupOption, groupingOfOption, groupOptions, tagPickerItems, THEME_CHOICES, typedValueItems, type PickerItem, type PickValue, type ThemePreference } from '@cinnabar/ui/logic';
import { markRaw, type ComputedRef, type ShallowRef } from 'vue';
import type { QueueRun, JobRun, JobRunCreated, Runner } from '../runner';
import type { LeaveTo, RunBy } from '../screen-keys';
import type { Target } from '../target';
import type { AppState, PickerKind, PickerTimeBox } from './app-state';
import type { OnRefresh } from './loading';
import { createRepeatBuilder } from './repeat-builder';
import { loadRepeatSubjects, pickRepeat, repeatPicker, type RepeatPick } from './repeat-picker';
import { summaryFor } from './selection';

/** R-161: what each picker's items pick (`PickValue`'s kinds); its builder lists only these, and its pick reads only these. */
type Kinds<K extends PickValue['kind']> = Extract<PickValue, { kind: K }>;
type DatePick = Kinds<'date' | 'time' | 'clear'>;
/** The pickers that list items (a date picker's are dates). */
type ListPicker = Exclude<PickerKind, DateField>;
interface PickOf {
  palette: Kinds<'command' | 'view' | 'task'>;
  move: Kinds<'view' | 'task' | 'top'>;
  'pin-group': Kinds<'group' | 'new-group'>;
  tags: Kinds<'tag' | 'add-tags'>;
  'show-tag': Kinds<'tag'>;
  theme: Kinds<'theme'>;
  'group-by': Kinds<'grouping'>;
  property: Kinds<'property'>;
  'property-value': Kinds<'option' | 'set' | 'clear' | 'date' | 'time'>;
  repeat: RepeatPick;
}

export interface PickerDeps {
  /** ADR 159: adds this module's step to the one refresh. */
  onRefresh: OnRefresh;
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  weekStart: ComputedRef<number>;
  /** [DATA-62] What a repeat's `workday` names. */
  workdays: ComputedRef<Weekdays>;
  tagNames: ComputedRef<string[]>;
  registry: CommandRegistry;
  context: (target: Target) => CommandContext;
  titleOf: (id: string) => string;
  keyOf: (id: string) => string | undefined;
  /** [CMD-45] A view's ⌘ number as shown. */
  jumpKey: (id: string) => string | undefined;
  themePreference: () => ThemePreference;
  /** [CMD-34] [CMD-35] The tag list. */
  loadTags: () => Promise<void>;
  oneTask: (ids: readonly string[]) => DecodedTask | undefined;
  enqueue: Runner['enqueue'];
  run: QueueRun;
  runNow: JobRun;
  runNowCreated: JobRunCreated;
  leaveEditor: (go: LeaveTo) => Promise<void> | void;
  /** [CMD-51] Inside a job: a view or task opened from outside the list, the editor and a screen left first (`editor.ts`, R-441). */
  openFromOutside: (open: () => Promise<void>, by: RunBy) => Promise<void> | void;
  openView: (id: string) => Promise<void>;
  /** [CMD-31] Loads a task and selects it alone with its detail pane (the store's, R-77). */
  openTask: (id: string) => Promise<void>;
}

type OpenPicker = NonNullable<AppState['picker']>;

/** [UI-47] [CMD-21] What a date picked runs with: a clear, a date with its time only if one was typed or changed (Q-N, [CMD-57]), or a time (or none) alone ([DATA-47]). */
function datePickArgs(pick: DatePick): { date: string | null; time?: string | null } | { time: string | null } {
  if (pick.kind === 'clear') return { date: null };
  if (pick.kind === 'time') return { time: pick.time };
  return { date: pick.date, ...(pick.time === undefined ? {} : { time: pick.time }) };
}

/**
 * [UI-47] A date picker's items, typed dates and calendar. `time`: the time format it shows a typed time in and the time its box
 * opens with ([CMD-57]: the one task's own, none for several), a built-in date's and a date property's alike ([PROP-27]).
 */
function datePicker(d: PickerDeps, title: string, value: unknown, o: { time: { format: TimeFormat; box: PickerTimeBox } }) {
  const today = d.state.today;
  const weekStart = d.weekStart.value;
  const on = (date: string, time?: string): DatePick => ({ kind: 'date', date, ...(time === undefined ? {} : { time }) });
  const items: PickerItem<DatePick>[] = [
    { pick: on(today), label: 'Today', hint: formatDayDate(today, today) },
    { pick: on(parseDateInput('tomorrow', today, weekStart) as string), label: 'Tomorrow' },
    { pick: on(startOfNextWeek(today, weekStart)), label: 'Next week' }, // ADR 072
    { pick: { kind: 'clear' }, label: 'Clear' },
  ];
  const extra = (q: string): PickerItem<DatePick>[] => {
    if (!q.trim()) return [];
    const typed = parseDateTimeInput(q, today, weekStart);
    if (!typed) return [];
    // [DATA-47] A time alone keeps each task's date (today's where it has none), as its hint says.
    // R-388, D109: "its own date": a task whose date is inherited has none of its own, and gets today's
    if (isTimeAlone(typed)) return [{ pick: { kind: 'time', time: typed.time }, label: formatTimeOfDay(typed.time, o.time.format), hint: 'each task keeps its own date; one without gets today' }];
    return [{ pick: on(typed.date, typed.time ?? undefined), label: formatDayDateTime(typed.date, typed.time, today, o.time.format), hint: q }];
  };
  return { title, placeholder: 'tmrw, next fri, oct 5…', items, extra, calendar: { value: typeof value === 'string' ? value : null, today, weekStart }, timeBox: o.time.box };
}

/** [CMD-31] Commands that run as they are; views and tasks once something typed matches them. */
function palettePicker(d: PickerDeps, p: OpenPicker): { title: string; placeholder: string; items: PickerItem<PickOf['palette']>[] } {
  return {
    title: 'Command palette', placeholder: 'Find tasks, views and commands',
    items: [
      ...d.registry.forPalette(d.context(p.target)).map((c) => {
        const hint = d.keyOf(c.id);
        return { pick: { kind: 'command' as const, id: c.id }, label: d.titleOf(c.id), group: 'Commands', ...(hint ? { hint } : {}) };
      }),
      ...d.state.views.map((v) => {
        const keys = d.jumpKey(v.id);
        return { pick: { kind: 'view' as const, id: v.id }, label: v.name, group: 'Views', searchOnly: true, ...(keys ? { hint: keys } : {}) };
      }),
      ...d.state.pickerTasks.map((t) => ({ pick: { kind: 'task' as const, id: t.id }, label: t.title, group: 'Tasks', searchOnly: true })),
    ],
  };
}

function pinGroupPicker(d: PickerDeps) {
  const { groups } = d.state;
  return {
    title: 'Pin as view', placeholder: 'Sidebar group, or a new group name',
    items: [...groups.map((g) => ({ pick: { kind: 'group' as const, id: g.id }, label: g.name })), { pick: { kind: 'group', id: null }, label: `No group (${SAVED_VIEWS})` }] satisfies PickerItem<PickOf['pin-group']>[],
    extra: (q: string): PickerItem<PickOf['pin-group']>[] => (q.trim() && !groups.some((g) => g.name.toLowerCase() === q.trim().toLowerCase())
      ? [{ pick: { kind: 'new-group', name: q.trim() }, label: `New group “${q.trim()}”` }]
      : []),
  };
}

function movePicker(d: PickerDeps) {
  return {
    title: 'Move to…', placeholder: 'A task to nest under, or a view',
    items: [
      ...d.state.pickerViews.map((v) => ({ pick: { kind: 'view' as const, id: v.id }, label: v.name, group: 'Views' })),
      { pick: { kind: 'top' }, label: 'Top level (no parent)', group: 'Tasks' },
      ...d.state.pickerTasks.map((t) => ({ pick: { kind: 'task' as const, id: t.id }, label: t.title, group: 'Tasks' })),
    ] satisfies PickerItem<PickOf['move']>[],
  };
}

/** [CMD-25] [CMD-34] What every task the open picker acts on has; nothing while it loads. */
const everyOf = (d: PickerDeps): SelectionSummary['every'] => d.state.pickerEvery ?? { tags: new Set(), options: {} };

/** A property's values for the tasks the picker was opened for; a date property's with the time box as it opened ([CMD-57]). */
function propertyValuePicker(d: PickerDeps, prop: PropertyDef, o: { ids: readonly string[]; schema: Schema; box: PickerTimeBox | undefined }) {
  const { ids, schema: s, box } = o;
  if (prop.type === 'select' || prop.type === 'multi_select') {
    // [CMD-25] Checked only when every selected task has it.
    const selected = everyOf(d).options[prop.key] ?? new Set<string>();
    return {
      title: prop.name, placeholder: prop.name, multi: prop.type === 'multi_select',
      items: [...prop.options.map((x) => ({ pick: { kind: 'option' as const, id: x.id }, label: x.label, checked: selected.has(x.id) })), { pick: { kind: 'clear' }, label: 'Clear' }] satisfies PickerItem<PickOf['property-value']>[],
    };
  }
  if (prop.type === 'date') return datePicker(d, prop.name, d.oneTask(ids)?.[prop.key], { time: { format: s.timeFormat, box: box ?? { opened: '' } } });
  // [PROP-21] Yes, No, Clear; no free text (ADR 071).
  if (prop.type === 'boolean') return { title: prop.name, placeholder: prop.name, items: ['Yes', 'No', 'Clear'].map((l): PickerItem<PickOf['property-value']> => ({ pick: l === 'Clear' ? { kind: 'clear' } : { kind: 'set', text: l }, label: l })) };
  return {
    title: prop.name, placeholder: prop.type === 'duration' ? DURATION_EXAMPLE : prop.name, items: [{ pick: { kind: 'clear' }, label: 'Clear' }] satisfies PickerItem<PickOf['property-value']>[],
    extra: (q: string): PickerItem<PickOf['property-value']>[] => typedValueItems(prop, q), // [PROP-20] [PROP-21]
  };
}

/**
 * [CMD-57] D110: a built-in date's time box when its picker opens: the one task's own time in the time format (empty for
 * several), and the zone that time was set in when it isn't this device's. Read once, at the opening (R-387).
 */
function timeBoxAtOpening(d: PickerDeps, field: ShownField, ids: readonly string[], s: Schema): PickerTimeBox {
  const one = d.oneTask(ids);
  const own = one ? ownTimeOf(one, field) : null;
  const zone = one ? ownTimeZoneElsewhere(one, field, d.core.clock.timeZone) : null;
  return { opened: own ? formatTimeOfDay(own, s.timeFormat) : '', ...(zone ? { zone } : {}) };
}

/** R-392: an open picker that is a built-in date's, with its time box. */
const isDatePicker = (p: OpenPicker): p is Extract<OpenPicker, { kind: DateField }> => isDateField(p.kind);

/** [UI-47] [CMD-57] A built-in date's picker: what it edits, as stored (D110): the calendar on the task's date, the box as it opened. */
function builtinDatePicker(d: PickerDeps, p: Extract<OpenPicker, { kind: DateField }>, s: Schema) {
  return datePicker(d, builtinName(p.kind), d.oneTask(p.target.selection)?.[p.kind], { time: { format: s.timeFormat, box: p.timeBox } });
}

/** What the open picker shows. */
function pickerProps(d: PickerDeps) {
  const p = d.state.picker;
  const s = d.schema.value;
  if (!p || !s) return null;
  const ids = p.target.selection; // ADR 055: the tasks the picker was opened for
  const kind = p.kind;
  if (isDatePicker(p)) return builtinDatePicker(d, p, s);
  if (isListPicker(kind)) return listPicker(d, kind, p, s);
  switch (kind) {
    case 'pin-group': return pinGroupPicker(d);
    case 'palette': return palettePicker(d, p);
    case 'tags': { // [CMD-34] Existing tags first, best match first; several words at once.
      const current = everyOf(d).tags;
      return { title: 'Tags', placeholder: 'Add or remove tags: work, home…', multi: true, items: [], search: (q: string) => tagPickerItems(q, d.tagNames.value, current) };
    }
    case 'move': return movePicker(d);
    case 'repeat': return repeatPicker(d, p.target); // [UI-102]
    case 'property-value': {
      const prop = p.property && findProperty(s, p.property, { flagged: false, hidden: false });
      return prop ? propertyValuePicker(d, prop, { ids, schema: s, box: p.timeBox }) : null;
    }
  }
}

const LIST_PICKERS = ['show-tag', 'theme', 'property', 'group-by'] as const;
const isListPicker = (kind: PickerKind): kind is (typeof LIST_PICKERS)[number] => (LIST_PICKERS as readonly PickerKind[]).includes(kind);

/** The pickers of a fixed list: a tag's tasks ([CMD-35]), the theme ([CMD-49]), a property, the view's grouping (ADR 212's amendment, point 11). */
function listPicker(d: PickerDeps, kind: (typeof LIST_PICKERS)[number], p: OpenPicker, s: Schema) {
  switch (kind) {
    case 'property':
      return { title: 'Set a property', placeholder: 'Property', items: s.properties.map((x): PickerItem<PickOf['property']> => ({ pick: { kind: 'property', id: x.id }, label: x.name, hint: typeLabel(x.type, 'hint') })) }; // R-135: the type's word, not its stored name
    case 'show-tag':
      return { title: 'Show tag…', placeholder: 'Tag', items: d.tagNames.value.map((t): PickerItem<PickOf['show-tag']> => ({ pick: { kind: 'tag', tag: t }, label: `#${t}` })) };
    case 'theme':
      return { title: 'Theme', placeholder: 'Theme', items: THEME_CHOICES.map((c): PickerItem<PickOf['theme']> => ({ pick: { kind: 'theme', theme: c.value }, label: c.label, checked: c.value === d.themePreference() })) };
    case 'group-by': return groupByPicker(p, s);
  }
}

/**
 * [UI-04] [UI-21] ADR 212's amendment, point 11: *Group this view by*: the view editor's groupings, the view's own marked;
 * the marked one picks the grouping as it is (its order kept), another starts at its order's defaults, as in the editor.
 */
function groupByPicker(p: OpenPicker, s: Schema) {
  const current = p.target.view ? groupingOf(p.target.view, s.filter) : null;
  const items = groupOptions(s.filter).map((o): PickerItem<PickOf['group-by']> => {
    const on = o.value === groupOption(current);
    return { pick: { kind: 'grouping', group_by: on ? current : groupingOfOption(o.value, s.filter) }, label: o.label, checked: on };
  });
  return { title: 'Group this view by', placeholder: 'Group by', items };
}

/** What a pick in each picker runs. */
function pickHandlers(d: PickerDeps, custom: (target: Target, typed: string) => void) {
  const { state } = d;

  /**
   * [CMD-51] The palette's pick, at its turn, on what it was opened for (ADR 055): a command, the editor left first unless
   * it stays; a view or a task, opened from outside the list (the editor, then a screen in its place, go first).
   */
  function palettePick(pick: PickOf['palette'], target: Target) {
    if (pick.kind === 'view') return d.openFromOutside(() => d.openView(pick.id), 'palette');
    if (pick.kind === 'task') return d.openFromOutside(() => d.openTask(pick.id), 'palette');
    if (d.registry.get(pick.id)?.screen === 'stays') return d.runNow(pick.id, { target, by: 'palette' });
    return d.leaveEditor(() => d.runNow(pick.id, { target, by: 'palette' }));
  }

  /**
   * [PROP-20] [PROP-21] A property's value picked or typed: set on the property the picker shows, by its id, whichever
   * command opened it (`P`'s too: its property, or its key, could change while the picker is open; ADR 138, ADR 125).
   */
  async function pickPropertyValue(p: OpenPicker, prop: PropertyDef, pick: PickOf['property-value']) {
    if (pick.kind === 'option' && prop.type === 'multi_select') return d.run('task.setProperty', { id: prop.id, toggle: pick.id }, p.target); // [CMD-25]
    const next = valueOf(prop, pick);
    if (next === undefined) return;
    if (prop.type !== 'multi_select') state.picker = null; // a multi-select's picker stays open, its Clear too
    await d.run('task.setProperty', { id: prop.id, value: next }, p.target);
  }

  /**
   * R-161: what a pick in each picker runs, typed by that picker's kinds (`PickOf`): a picker without its entry, or without
   * kinds of its own, doesn't compile. Every one but the palette runs the command its kind names (ADR 064, ADR 138); a
   * sidebar group, Move to…, a tag's tasks and the theme close as they run it.
   */
  const byPicker: { [K in ListPicker]: (p: OpenPicker, pick: PickOf[K], schema: Schema) => unknown } = {
    palette: (p, pick) => {
      state.picker = null;
      return d.enqueue(() => palettePick(pick, p.target), `Palette ${pick.kind}`);
    },
    // arch-exception(command-wrapper-action): a picker's handler (what its pick runs), not a store action a control could run itself
    tags: (p, pick) => d.run('task.setTags', pick.kind === 'tag' ? { toggle: pick.tag } : { add: [...pick.tags] }, p.target), // [CMD-25] [CMD-34] for one task or several
    property: (p, pick, s) => {
      state.picker = propertyValueState(d, p.target, findProperty(s, pick.id, { flagged: false, hidden: false }), s); // as the schema shows it now
    },
    'property-value': (p, pick, s) => {
      const prop = p.property && findProperty(s, p.property, { flagged: false, hidden: false });
      return prop ? pickPropertyValue(p, prop, pick) : undefined;
    },
    'pin-group': (p, pick) => closing(() => (pick.kind === 'new-group' ? pinInNewGroup(p, pick.name) : d.run('task.pinAsView', { groupId: pick.id }, p.target))),
    move: (p, to) => closing(() => d.run('task.moveTo', to.kind === 'view' ? { view: to.id } : to.kind === 'top' ? { task: null } : { task: to.id }, p.target)),
    'show-tag': (p, pick) => closing(() => d.run('tag.show', { tag: pick.tag }, p.target)), // [CMD-35]
    theme: (p, pick) => closing(() => d.run('settings.setTheme', { theme: pick.theme }, p.target)), // [CMD-49]
    'group-by': (p, pick) => closing(() => d.run('view.groupBy', { group_by: pick.group_by }, p.target)), // [UI-04] point 11
    repeat: (p, pick) => pickRepeat(d, p.target, pick, custom), // [CMD-58]
  };
  /** [VIEW-05] B-39: a new group typed in Pin as view's picker: *New sidebar group* makes it, then the task's view is pinned there, in one job (two undo steps). */
  const pinInNewGroup = (p: OpenPicker, name: string) => d.enqueue(async () => {
    const made = await d.runNowCreated('group.create', { args: { name }, target: p.target });
    if (made?.kind === 'group') await d.runNow('task.pinAsView', { args: { groupId: made.id }, target: p.target });
  }, 'Pin as view in a new group');
  /** [UI-47] A date picked or cleared, on the field the picker sets. */
  const datePick = (field: DateField, p: OpenPicker, pick: DatePick) => closing(() => d.run(DATE_FIELD_COMMANDS[field].command, datePickArgs(pick), p.target));
  const closing = (run: () => unknown) => {
    state.picker = null;
    return run();
  };

  return { byPicker, datePick };
}

/** [CMD-57] [PROP-27] A property's value picker, opened: a date property's with its time box, read now (R-387). */
function propertyValueState(d: PickerDeps, target: Target, prop: PropertyDef | undefined, s: Schema): OpenPicker {
  const timeBox = prop?.type === 'date' ? timeBoxAtOpening(d, { property: prop.key }, target.selection, s) : undefined;
  return { kind: 'property-value', target, ...(prop ? { property: prop.id } : {}), ...(timeBox ? { timeBox } : {}) };
}

/**
 * [PROP-20] [PROP-21] The value a pick sets on a property, by its type's one reader; undefined when typed text isn't one. A date
 * picked alone keeps each task's own time; with a time, or a time alone, it is an edit each task's value is made from (D123).
 */
function valueOf(prop: PropertyDef, pick: PickOf['property-value']): unknown {
  switch (pick.kind) {
    case 'clear': return null;
    case 'option': return pick.id;
    case 'date': return pick.time === undefined ? pick.date : dateEditValue({ date: pick.date, time: pick.time });
    case 'time': return dateEditValue({ time: pick.time });
    case 'set': return parseValue(prop, pick.text);
  }
}

export function createPickers(d: PickerDeps) {
  const { state } = d;
  const builder = createRepeatBuilder(d); // [UI-102]
  const pick_ = pickHandlers(d, builder.open);

  /** R-11 The tasks and views a picker lists ([CMD-31], [CMD-11]): loaded when it opens and by the refresh while it's open (ADR 057). */
  async function loadPickerLists(kind: PickerKind, target: Target) {
    // B-87: raw (app-state.ts)
    if (kind === 'palette') state.pickerTasks = markRaw(await paletteTasks(d.core));
    else if (kind === 'move') {
      const { tasks, views } = await moveToTargets(d.context(target));
      state.pickerTasks = markRaw(tasks);
      state.pickerViews = markRaw(views);
    }
    else if (kind === 'tags' || kind === 'property-value') await loadEvery(target);
    else if (kind === 'repeat' && d.schema.value) await loadRepeatSubjects(d, target, d.schema.value); // [UI-102]
  }
  /**
   * [CMD-25] [CMD-34] R-319: what every task it acts on has, read from storage, not from the rows the list has loaded;
   * R-342: the selection's summary when it was read for these tasks (10,000 of them decoded again was about 310 ms of
   * the picker's opening at 4 times slower).
   */
  async function loadEvery(target: Target) {
    const s = d.schema.value;
    if (s) state.pickerEvery = markRaw((summaryFor(state, target.selection) ?? (await selectionSummary(d.core, s, target.selection))).every);
  }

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
      picker = propertyValueState(d, target, how.property === undefined ? undefined : findProperty(s, how.property, { flagged: false, hidden: false }), s);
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
    return kind === 'property' && property ? openPicker('property-value', target, { property }) : openPicker(kind, target);
  }

  d.onRefresh(async () => {
    if (state.picker) await loadPickerLists(state.picker.kind, state.picker.target);
  });
  /** The open picker's props, and whether its lists are still loading (D87). */
  const shownPicker = () => {
    const props = pickerProps(d);
    return props && { ...props, loading: state.pickerLoading };
  };
  return { openPicker, openFor, pickerProps: shownPicker, onPick, repeatBuilder: builder };
}
