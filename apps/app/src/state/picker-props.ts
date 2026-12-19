// What each picker shows (ADR 112): its title, its items and what typing adds, read from the picker as it was opened.
import {
  deviceZones,
  DURATION_EXAMPLE,
  findProperty,
  groupingOf,
  isTimeAlone,
  ownTimeOf,
  ownTimeZoneElsewhere,
  parseDateInput,
  parseDateTimeInput,
  SAVED_VIEWS,
  viewGroupOf,
  type CommandContext,
  type CommandId,
  type CommandRegistry,
  type CoreContext,
  type DecodedTask,
  type PropertyDef,
  type Schema,
  type SelectionSummary,
  type ShownField,
  type TimeFormat,
  type Weekdays,
} from '@cinnabar/core';
import {
  builtinName,
  formatDayDate,
  isDateField,
  startOfNextWeek,
  typeLabel,
  type DateField,
  foldCase,
} from '@cinnabar/filter';
import {
  formatDayDateTime,
  formatTimeOfDay,
  groupOption,
  groupingOfOption,
  groupOptions,
  homeZoneChoices,
  tagPickerItems,
  THEME_CHOICES,
  typedValueItems,
  VIEW_ICON_PICKER,
  viewIconItems,
  type PickerItem,
  type PickValue,
  type ThemePreference,
} from '@cinnabar/ui/logic';
import type { ComputedRef, ShallowRef } from 'vue';
import { type QueueRun, type JobRun, type JobRunCreated, type Runner, type OnRefresh } from '../runner';
import type { LeaveTo, RunBy } from '../screen-keys';
import type { Target } from '../target';
import type { AppState, PickerKind, PickerTimeBox } from './app-state';
import { repeatPicker, type RepeatPick } from './repeat-picker';

/** R-161: what each picker's items pick (`PickValue`'s kinds); its builder lists only these, and its pick reads only these. */
type Kinds<K extends PickValue['kind']> = Extract<PickValue, { kind: K }>;
/** [VIEW-05] [CMD-62] The sidebar-group picker's kinds, for Pin as view and Move view to sidebar group alike. */
type GroupPick = Kinds<'group' | 'new-group'>;
export type DatePick = Kinds<'date' | 'time' | 'clear'>;
/** The pickers that list items (a date picker's are dates). */
export type ListPicker = Exclude<PickerKind, DateField>;
export interface PickOf {
  palette: Kinds<'command' | 'view' | 'task'>;
  move: Kinds<'view' | 'task' | 'top'>;
  'pin-group': GroupPick;
  'move-group': GroupPick;
  tags: Kinds<'tag' | 'add-tags'>;
  'show-tag': Kinds<'tag'>;
  theme: Kinds<'theme'>;
  'home-zone': Kinds<'zone'>;
  'group-by': Kinds<'grouping'>;
  'view-icon': Kinds<'icon'>;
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
  /** [CMD-64] A palette pick of a command that copies: its copy started now, `turn` queued after it; undefined for any other. */
  pickCopying: (id: CommandId, target: Target, turn: () => Promise<void> | void) => Promise<void> | undefined;
  runNow: JobRun;
  runNowCreated: JobRunCreated;
  leaveEditor: (go: LeaveTo) => Promise<void> | void;
  /** [CMD-51] Inside a job: a view or task opened from outside the list, the editor and a screen left first (`editor.ts`, R-441). */
  openFromOutside: (open: () => Promise<void>, by: RunBy) => Promise<void> | void;
  openView: (id: string) => Promise<void>;
  /** [CMD-31] ADR 238: a task chosen in the palette, shown in a list that holds it, selected with its details (`picked-task.ts`). */
  openPicked: (id: string) => Promise<void>;
}

export type OpenPicker = NonNullable<AppState['picker']>;

/**
 * [UI-47] A date picker's items, typed dates and calendar. `time`: the time format it shows a typed time in and the time its box
 * opens with ([CMD-57]: the one task's own, none for several), a built-in date's and a date property's alike ([PROP-27]).
 */
function datePicker(
  d: PickerDeps,
  title: string,
  value: unknown,
  o: { time: { format: TimeFormat; box: PickerTimeBox } },
) {
  const today = d.state.today;
  const weekStart = d.weekStart.value;
  const on = (date: string, time?: string): DatePick => ({
    kind: 'date',
    date,
    ...(time === undefined ? {} : { time }),
  });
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
    if (isTimeAlone(typed))
      return [
        {
          pick: { kind: 'time', time: typed.time },
          label: formatTimeOfDay(typed.time, o.time.format),
          hint: 'each task keeps its own date; one without gets today',
        },
      ];
    return [
      {
        pick: on(typed.date, typed.time ?? undefined),
        label: formatDayDateTime(typed.date, typed.time, today, o.time.format),
        hint: q,
      },
    ];
  };
  return {
    title,
    placeholder: 'tmrw, next fri, oct 5…',
    items,
    extra,
    calendar: { value: typeof value === 'string' ? value : null, today, weekStart },
    timeBox: o.time.box,
  };
}

/** [CMD-31] Commands that run as they are; views and tasks once something typed matches them. */
function palettePicker(
  d: PickerDeps,
  p: OpenPicker,
): { title: string; placeholder: string; items: PickerItem<PickOf['palette']>[] } {
  return {
    title: 'Command palette',
    placeholder: 'Find tasks, views and commands',
    items: [
      ...d.registry.forPalette(d.context(p.target)).map((c) => {
        const hint = d.keyOf(c.id);
        return {
          pick: { kind: 'command' as const, id: c.id },
          label: d.titleOf(c.id),
          group: 'Commands',
          ...(hint ? { hint } : {}),
        };
      }),
      ...d.state.views.map((v) => {
        const keys = d.jumpKey(v.id);
        return {
          pick: { kind: 'view' as const, id: v.id },
          label: v.name,
          group: 'Views',
          searchOnly: true,
          ...(keys ? { hint: keys } : {}),
        };
      }),
      ...d.state.pickerTasks.map((t) => ({
        pick: { kind: 'task' as const, id: t.id },
        label: t.title,
        group: 'Tasks',
        searchOnly: true,
      })),
    ],
  };
}

/**
 * [VIEW-05] [CMD-62] The sidebar-group picker, for *Pin as view* or for moving the target's view to a group: the groups in
 * order, Saved views, and a new group for a name typed that none has; moving, the view's own group ticked.
 */
function sidebarGroupPicker(d: PickerDeps, p: OpenPicker, purpose: 'pin-group' | 'move-group') {
  const { groups } = d.state;
  const own = purpose === 'move-group' && p.target.view ? viewGroupOf(p.target.view, groups) : undefined;
  return {
    title: purpose === 'pin-group' ? 'Pin as view' : 'Move view to sidebar group',
    placeholder: 'Sidebar group, or a new group name',
    items: [
      ...groups.map((g) => ({ pick: { kind: 'group' as const, id: g.id }, label: g.name, checked: own === g.id })),
      { pick: { kind: 'group', id: null }, label: `No group (${SAVED_VIEWS})`, checked: own === null },
    ] satisfies PickerItem<GroupPick>[],
    extra: (q: string): PickerItem<GroupPick>[] =>
      q.trim() && !groups.some((g) => foldCase(g.name) === foldCase(q.trim()))
        ? [{ pick: { kind: 'new-group', name: q.trim() }, label: `New group “${q.trim()}”` }]
        : [],
  };
}

function movePicker(d: PickerDeps) {
  return {
    title: 'Move to…',
    placeholder: 'A task to nest under, or a view',
    items: [
      ...d.state.pickerViews.map((v) => ({ pick: { kind: 'view' as const, id: v.id }, label: v.name, group: 'Views' })),
      { pick: { kind: 'top' }, label: 'Top level (no parent)', group: 'Tasks' },
      ...d.state.pickerTasks.map((t) => ({
        pick: { kind: 'task' as const, id: t.id },
        label: t.title,
        group: 'Tasks',
      })),
    ] satisfies PickerItem<PickOf['move']>[],
  };
}

/** [CMD-25] [CMD-34] What every task the open picker acts on has; nothing while it loads. */
const everyOf = (d: PickerDeps): SelectionSummary['every'] => d.state.pickerEvery ?? { tags: new Set(), options: {} };

/** A property's values for the tasks the picker was opened for; a date property's with the time box as it opened ([CMD-57]). */
function propertyValuePicker(
  d: PickerDeps,
  prop: PropertyDef,
  o: { ids: readonly string[]; schema: Schema; box: PickerTimeBox | undefined },
) {
  const { ids, schema: s, box } = o;
  if (prop.type === 'select' || prop.type === 'multi_select') {
    // [CMD-25] Checked only when every selected task has it.
    const selected = everyOf(d).options[prop.key] ?? new Set<string>();
    return {
      title: prop.name,
      placeholder: prop.name,
      multi: prop.type === 'multi_select',
      items: [
        ...prop.options.map((x) => ({
          pick: { kind: 'option' as const, id: x.id },
          label: x.label,
          checked: selected.has(x.id),
        })),
        { pick: { kind: 'clear' }, label: 'Clear' },
      ] satisfies PickerItem<PickOf['property-value']>[],
    };
  }
  if (prop.type === 'date')
    return datePicker(d, prop.name, d.oneTask(ids)?.[prop.key], {
      time: { format: s.timeFormat, box: box ?? { opened: '' } },
    });
  // [PROP-21] Yes, No, Clear; no free text (ADR 071).
  if (prop.type === 'boolean')
    return {
      title: prop.name,
      placeholder: prop.name,
      items: ['Yes', 'No', 'Clear'].map((l): PickerItem<PickOf['property-value']> => ({
        pick: l === 'Clear' ? { kind: 'clear' } : { kind: 'set', text: l },
        label: l,
      })),
    };
  return {
    title: prop.name,
    placeholder: prop.type === 'duration' ? DURATION_EXAMPLE : prop.name,
    items: [{ pick: { kind: 'clear' }, label: 'Clear' }] satisfies PickerItem<PickOf['property-value']>[],
    extra: (q: string): PickerItem<PickOf['property-value']>[] => typedValueItems(prop, q), // [PROP-20] [PROP-21]
  };
}

/**
 * [CMD-57] D110: a built-in date's time box when its picker opens: the one task's own time in the time format (empty for
 * several), and the zone that time was set in when it isn't this device's. Read once, at the opening (R-387).
 */
export function timeBoxAtOpening(d: PickerDeps, field: ShownField, ids: readonly string[], s: Schema): PickerTimeBox {
  const one = d.oneTask(ids);
  const own = one ? ownTimeOf(one, field) : null;
  const zone = one ? ownTimeZoneElsewhere(one, field, d.core.clock.timeZone) : null;
  return { opened: own ? formatTimeOfDay(own, s.timeFormat) : '', ...(zone ? { zone } : {}) };
}

/** R-392: an open picker that is a built-in date's, with its time box. */
export const isDatePicker = (p: OpenPicker): p is Extract<OpenPicker, { kind: DateField }> => isDateField(p.kind);

/** [UI-47] [CMD-57] A built-in date's picker: what it edits, as stored (D110): the calendar on the task's date, the box as it opened. */
function builtinDatePicker(d: PickerDeps, p: Extract<OpenPicker, { kind: DateField }>, s: Schema) {
  return datePicker(d, builtinName(p.kind), d.oneTask(p.target.selection)?.[p.kind], {
    time: { format: s.timeFormat, box: p.timeBox },
  });
}

/** What the open picker shows. */
export function pickerProps(d: PickerDeps) {
  const p = d.state.picker;
  const s = d.schema.value;
  if (!p || !s) return null;
  const ids = p.target.selection; // ADR 055: the tasks the picker was opened for
  const kind = p.kind;
  if (isDatePicker(p)) return builtinDatePicker(d, p, s);
  if (isListPicker(kind)) return listPicker(d, kind, p, s);
  switch (kind) {
    case 'pin-group':
    case 'move-group':
      return sidebarGroupPicker(d, p, kind);
    case 'palette':
      return palettePicker(d, p);
    case 'tags': {
      // [CMD-34] Existing tags first, best match first; several words at once.
      const current = everyOf(d).tags;
      return {
        title: 'Tags',
        placeholder: 'Add or remove tags: work, home…',
        multi: true,
        items: [],
        search: (q: string) => tagPickerItems(q, d.tagNames.value, current),
      };
    }
    case 'move':
      return movePicker(d);
    case 'repeat':
      return repeatPicker(d, p.target); // [UI-102]
    case 'property-value': {
      const prop = p.property && findProperty(s, p.property, { flagged: false, hidden: false });
      return prop ? propertyValuePicker(d, prop, { ids, schema: s, box: p.timeBox }) : null;
    }
  }
}

const LIST_PICKERS = ['show-tag', 'theme', 'home-zone', 'property', 'group-by', 'view-icon'] as const;
const isListPicker = (kind: PickerKind): kind is (typeof LIST_PICKERS)[number] =>
  (LIST_PICKERS as readonly PickerKind[]).includes(kind);

/** The pickers of a fixed list: a tag's tasks ([CMD-35]), the theme ([CMD-49]), the home time zone ([DATA-42]), a property, the view's grouping (ADR 212's amendment, point 11). */
function listPicker(d: PickerDeps, kind: (typeof LIST_PICKERS)[number], p: OpenPicker, s: Schema) {
  switch (kind) {
    case 'property':
      return {
        title: 'Set a property',
        placeholder: 'Property',
        items: s.properties.map((x): PickerItem<PickOf['property']> => ({
          pick: { kind: 'property', id: x.id },
          label: x.name,
          hint: typeLabel(x.type, 'hint'),
        })),
      }; // R-135: the type's word, not its stored name
    case 'show-tag':
      return {
        title: 'Show tag…',
        placeholder: 'Tag',
        items: d.tagNames.value.map((t): PickerItem<PickOf['show-tag']> => ({
          pick: { kind: 'tag', tag: t },
          label: `#${t}`,
        })),
      };
    case 'theme':
      return {
        title: 'Theme',
        placeholder: 'Theme',
        items: THEME_CHOICES.map((c): PickerItem<PickOf['theme']> => ({
          pick: { kind: 'theme', theme: c.value },
          label: c.label,
          checked: c.value === d.themePreference(),
        })),
      };
    case 'home-zone':
      return homeZonePicker(d, s);
    case 'group-by':
      return groupByPicker(p, s);
    case 'view-icon':
      return viewIconPicker(p);
  }
}

/**
 * [DATA-42] *Set home time zone…*: this device's zone first, the device's zones after it, each by its current name (a
 * renamed one's older name its hint, found by either), the current one ticked.
 */
function homeZonePicker(d: PickerDeps, s: Schema) {
  return {
    title: 'Home time zone',
    placeholder: 'Time zone',
    items: homeZoneChoices(d.core.clock.timeZone, s.homeTimeZone, deviceZones()).map(
      (c): PickerItem<PickOf['home-zone']> => ({
        pick: { kind: 'zone', zone: c.zone },
        label: c.label,
        ...(c.formerly ? { hint: c.formerly } : {}),
        checked: c.zone === s.homeTimeZone, // read by its current name
      }),
    ),
  };
}

/**
 * [UI-04] [UI-21] ADR 212's amendment, point 11: *Group this view by*: the view editor's groupings, the view's own marked;
 * the marked one picks the grouping as it is (its order kept), another starts at its order's defaults, as in the editor.
 */
function groupByPicker(p: OpenPicker, s: Schema) {
  const current = p.target.view ? groupingOf(p.target.view, s.filter) : null;
  const items = groupOptions(s.filter).map((o): PickerItem<PickOf['group-by']> => {
    const on = o.value === groupOption(current);
    return {
      pick: { kind: 'grouping', group_by: on ? current : groupingOfOption(o.value, s.filter) },
      label: o.label,
      checked: on,
    };
  });
  return { title: 'Group this view by', placeholder: 'Group by', items };
}

/**
 * [VIEW-01] ADR 228: *Change icon…*: every icon a view may have, each drawn beside its name, the view's own ticked (none for
 * a name this build doesn't draw), so Enter keeps it ([CMD-13]).
 */
function viewIconPicker(p: OpenPicker) {
  const items = viewIconItems(p.target.view?.icon ?? null, (icon): PickOf['view-icon'] => ({ kind: 'icon', icon }));
  return { ...VIEW_ICON_PICKER, items };
}

/** [CMD-57] [PROP-27] A property's value picker, opened: a date property's with its time box, read now (R-387). */
export function propertyValueState(
  d: PickerDeps,
  target: Target,
  prop: PropertyDef | undefined,
  s: Schema,
): OpenPicker {
  const timeBox = prop?.type === 'date' ? timeBoxAtOpening(d, { property: prop.key }, target.selection, s) : undefined;
  return { kind: 'property-value', target, ...(prop ? { property: prop.id } : {}), ...(timeBox ? { timeBox } : {}) };
}
