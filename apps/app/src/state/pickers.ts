// The pickers (ADR 112): what each one lists, loaded when it opens and by the refresh while it is
// open (R-11), and what a pick runs: the command its kind names, on the target it was opened for (ADR 055, ADR 064).
import { DATE_FIELD_COMMANDS, DURATION_EXAMPLE, findProperty, moveToTargets, paletteTasks, parseDateInput, parseValue, SAVED_VIEWS, type CommandContext, type CommandRegistry, type CoreContext, type PropertyDef, type Schema } from '@cinnabar/core';
import { builtinName, isDateField, startOfNextWeek, type DateField, type PropId, type TaskRow } from '@cinnabar/filter';
import { formatDayDate, tagPickerItems, THEME_CHOICES, typedValueItems, type PickerItem, type ThemePreference } from '@cinnabar/ui/logic';
import type { ComputedRef, ShallowRef } from 'vue';
import type { QueueRun, JobRun, Runner } from '../runner';
import { listFirst, type LeaveTo } from '../screen-keys';
import type { Target } from '../target';
import type { AppState, PickerKind } from './app-state';
import type { OnRefresh } from './loading';

/** The pickers that close on a pick and run their one command (`runClosing`). */
type ClosingPicker = DateField | 'pin-group' | 'move';
/** A pick: its kind (`opt`, `view`, `new`, …), what follows the kind, and the whole value. */
type Pick = { kind: string | undefined; arg: string; value: string };

export interface PickerDeps {
  /** ADR 159: adds this module's step to the one refresh. */
  onRefresh: OnRefresh;
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  weekStart: ComputedRef<number>;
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
  oneTask: (ids: readonly string[]) => TaskRow | undefined;
  rowsOf: (ids: readonly string[]) => TaskRow[];
  enqueue: Runner['enqueue'];
  run: QueueRun;
  runNow: JobRun;
  leaveEditor: (go: LeaveTo) => Promise<void> | void;
  closeScreen: () => void;
  openView: (id: string) => Promise<void>;
  loadRows: (ids: readonly string[]) => Promise<void>;
  /** Selects a task alone and opens its detail pane (`selection.ts`, R-77). */
  openTaskNow: (idOrKey: string) => void;
}

type OpenPicker = NonNullable<AppState['picker']>;

/** [CMD-25] Items every one of these tasks has (tags, multi-select options): shown checked. */
const sharedValues = (rows: TaskRow[], valuesOf: (r: TaskRow) => readonly string[]) => {
  const [first, ...rest] = rows;
  return new Set(first ? valuesOf(first).filter((v) => rest.every((r) => valuesOf(r).includes(v))) : []);
};
/** A select's or multi-select's chosen options on one task. */
const optionsOf = (r: TaskRow, key: string) => { const v = r[key]; return Array.isArray(v) ? (v as string[]) : v ? [String(v)] : []; };

/** [UI-47] A date picker's items, typed dates and calendar. */
function datePicker(d: PickerDeps, title: string, value: unknown) {
  const today = d.state.today;
  const weekStart = d.weekStart.value;
  const items: PickerItem[] = [
    { value: today, label: 'Today', hint: formatDayDate(today, today) },
    { value: parseDateInput('tomorrow', today, weekStart) as string, label: 'Tomorrow' },
    { value: startOfNextWeek(today, weekStart), label: 'Next week' }, // ADR 072
    { value: 'clear', label: 'Clear' },
  ];
  const extra = (q: string): PickerItem[] => {
    if (!q.trim()) return [];
    const date = parseDateInput(q, today, weekStart);
    return date ? [{ value: date, label: formatDayDate(date, today), hint: q }] : [];
  };
  return { title, placeholder: 'tmrw, next fri, oct 5…', items, extra, calendar: { value: typeof value === 'string' ? value : null, today, weekStart } };
}

/** [CMD-31] Commands that run as they are; views and tasks once something typed matches them. */
function palettePicker(d: PickerDeps, p: OpenPicker) {
  return {
    title: 'Command palette', placeholder: 'Find tasks, views and commands',
    items: [
      ...d.registry.forPalette(d.context(p.target)).map((c) => {
        const hint = d.keyOf(c.id);
        return { value: `cmd:${c.id}`, label: d.titleOf(c.id), group: 'Commands', ...(hint ? { hint } : {}) };
      }),
      ...d.state.views.map((v) => {
        const keys = d.jumpKey(v.id);
        return { value: `view:${v.id}`, label: v.name, group: 'Views', searchOnly: true, ...(keys ? { hint: keys } : {}) };
      }),
      ...d.state.pickerTasks.map((t) => ({ value: `task:${t.id}`, label: t.title, group: 'Tasks', searchOnly: true })),
    ],
  };
}

function pinGroupPicker(d: PickerDeps) {
  const { groups } = d.state;
  return {
    title: 'Pin as view', placeholder: 'Sidebar group, or a new group name',
    items: [...groups.map((g) => ({ value: `group:${g.id}`, label: g.name })), { value: 'group:', label: `No group (${SAVED_VIEWS})` }],
    extra: (q: string) => (q.trim() && !groups.some((g) => g.name.toLowerCase() === q.trim().toLowerCase())
      ? [{ value: `new:${q.trim()}`, label: `New group “${q.trim()}”` }]
      : []),
  };
}

function movePicker(d: PickerDeps) {
  return {
    title: 'Move to…', placeholder: 'A task to nest under, or a view',
    items: [
      ...d.state.pickerViews.map((v) => ({ value: `view:${v.id}`, label: v.name, group: 'Views' })),
      { value: 'top', label: 'Top level (no parent)', group: 'Tasks' },
      ...d.state.pickerTasks.map((t) => ({ value: `task:${t.id}`, label: t.title, group: 'Tasks' })),
    ],
  };
}

/** A property's values for the tasks the picker was opened for. */
function propertyValuePicker(d: PickerDeps, prop: PropertyDef, ids: readonly string[]) {
  if (prop.type === 'select' || prop.type === 'multi_select') {
    // [CMD-25] Checked only when every selected task has it.
    const selected = sharedValues(d.rowsOf(ids), (r) => optionsOf(r, prop.key));
    return {
      title: prop.name, placeholder: prop.name, multi: prop.type === 'multi_select',
      items: [...prop.options.map((x) => ({ value: `opt:${x.id}`, label: x.label, checked: selected.has(x.id) })), { value: 'clear', label: 'Clear' }],
    };
  }
  if (prop.type === 'date') return datePicker(d, prop.name, d.oneTask(ids)?.[prop.key]);
  // [PROP-21] Yes, No, Clear; no free text (ADR 071).
  if (prop.type === 'boolean') return { title: prop.name, placeholder: prop.name, items: ['Yes', 'No', 'Clear'].map((l) => ({ value: l === 'Clear' ? 'clear' : `set:${l}`, label: l })) };
  return {
    title: prop.name, placeholder: prop.type === 'duration' ? DURATION_EXAMPLE : prop.name, items: [{ value: 'clear', label: 'Clear' }],
    extra: (q: string): PickerItem[] => typedValueItems(prop, q), // [PROP-20] [PROP-21]
  };
}

/** What the open picker shows. */
function pickerProps(d: PickerDeps) {
  const p = d.state.picker;
  const s = d.schema.value;
  if (!p || !s) return null;
  const ids = p.target.selection; // ADR 055: the tasks the picker was opened for
  const kind = p.kind;
  if (isDateField(kind)) return datePicker(d, builtinName(kind), d.oneTask(ids)?.[kind]);
  switch (kind) {
    case 'pin-group': return pinGroupPicker(d);
    case 'palette': return palettePicker(d, p);
    case 'tags': { // [CMD-34] Existing tags first, best match first; several words at once.
      const current = sharedValues(d.rowsOf(ids), (r) => (r.tags as string[] | undefined) ?? []);
      return { title: 'Tags', placeholder: 'Add or remove tags: work, home…', multi: true, items: [], search: (q: string) => tagPickerItems(q, d.tagNames.value, current) };
    }
    case 'show-tag': // [CMD-35]
      return { title: 'Show tag…', placeholder: 'Tag', items: d.tagNames.value.map((t) => ({ value: t, label: `#${t}` })) };
    case 'theme': // [CMD-49]
      return { title: 'Theme', placeholder: 'Theme', items: THEME_CHOICES.map((c) => ({ value: c.value, label: c.label, checked: c.value === d.themePreference() })) };
    case 'move': return movePicker(d);
    case 'property':
      return { title: 'Set a property', placeholder: 'Property', items: s.properties.map((x) => ({ value: x.id, label: x.name, hint: x.type })) };
    case 'property-value': {
      const prop = p.property && findProperty(s, p.property, { flagged: false, hidden: false });
      return prop ? propertyValuePicker(d, prop, ids) : null;
    }
  }
}

/** What a pick in each picker runs. */
function pickHandlers(d: PickerDeps) {
  const { state } = d;

  /** [CMD-51] The palette's pick, at its turn, on what it was opened for (ADR 055): the list's, so a screen in its place goes first. */
  async function palettePick(kind: string | undefined, arg: string, target: Target) {
    if (kind === 'cmd') return d.runNow(d.registry.paletteIdOf(arg), { target, by: 'palette' });
    if (listFirst(state.screen, undefined, 'palette')) d.closeScreen();
    if (kind === 'view') return d.openView(arg);
    await d.loadRows([arg]);
    d.openTaskNow(arg);
  }

  /**
   * [PROP-20] [PROP-21] A property's value picked or typed: set on the property the picker shows, by its id, whichever
   * command opened it (`P`'s too: its property, or its key, could change while the picker is open; ADR 138, ADR 125).
   */
  async function pickPropertyValue(p: OpenPicker, prop: PropertyDef, value: string) {
    const [kind, ...rest] = value.split(':');
    const arg = rest.join(':');
    let next: unknown;
    if (value === 'clear') next = null;
    else if (kind === 'opt' && prop.type === 'multi_select') {
      await d.run('task.setProperty', { id: prop.id, toggle: arg }, p.target); // [CMD-25]
      return;
    } else if (kind === 'opt') next = arg;
    else if (prop.type === 'date') next = value;
    else {
      next = parseValue(prop, arg); // [PROP-20] [PROP-21] one reader per type
      if (next === undefined) return;
    }
    if (prop.type !== 'multi_select') state.picker = null;
    await d.run('task.setProperty', { id: prop.id, value: next }, p.target);
  }

  /** The pickers left once the others are handled run their one command (ADR 064): a date, a sidebar group, Move to…. */
  function runClosing(picker: ClosingPicker, { kind, arg, value }: Pick, target: Target) {
    if (picker === 'pin-group') return d.run('task.pinAsView', kind === 'new' ? { newGroup: arg } : { groupId: arg || null }, target);
    if (picker === 'move') return d.run('task.moveTo', kind === 'view' ? { view: arg } : kind === 'top' ? { task: null } : { task: arg }, target);
    return d.run(DATE_FIELD_COMMANDS[picker].command, { date: value === 'clear' ? null : value }, target);
  }

  /** [CMD-35] [CMD-49] The pickers whose pick is their command's one argument. */
  function runArgument(picker: 'show-tag' | 'theme', value: string, target: Target) {
    if (picker === 'show-tag') return d.run('tag.show', { tag: value }, target);
    const theme = THEME_CHOICES.find((c) => c.value === value)?.value;
    if (!theme) throw new Error(`No theme "${value}".`); // the picker lists only THEME_CHOICES
    return d.run('settings.setTheme', { theme }, target);
  }

  return { palettePick, pickPropertyValue, runClosing, runArgument };
}

export function createPickers(d: PickerDeps) {
  const { state } = d;
  const pick = pickHandlers(d);

  /** R-11 The tasks and views a picker lists ([CMD-31], [CMD-11]): loaded when it opens and by the refresh while it's open (ADR 057). */
  async function loadPickerLists(kind: PickerKind, target: Target) {
    if (kind === 'palette') state.pickerTasks = await paletteTasks(d.core);
    else if (kind === 'move') ({ tasks: state.pickerTasks, views: state.pickerViews } = await moveToTargets(d.context(target)));
  }

  /** Opens a picker for a target: what is picked acts on it (ADR 055). */
  async function openPicker(kind: PickerKind, target: Target, how: { property?: PropId } = {}) {
    await loadPickerLists(kind, target);
    if (kind === 'tags' || kind === 'show-tag') await d.loadTags(); // [CMD-34] [CMD-35]
    state.picker = { kind, target, ...(how.property ? { property: how.property } : {}) };
  }

  async function onPick(value: string) {
    const p = state.picker;
    const s = d.schema.value;
    if (!p || !s) return;
    const [kind, ...rest] = value.split(':');
    const arg = rest.join(':');
    // Every picker but the palette runs the command its kind names (ADR 064, ADR 138).
    const picker = p.kind;
    switch (picker) {
      case 'show-tag':
      case 'theme':
        state.picker = null;
        return pick.runArgument(picker, value, p.target);
      case 'palette':
        state.picker = null;
        return d.enqueue(() => (kind === 'cmd' && d.registry.get(arg)?.screen === 'stays' ? pick.palettePick(kind, arg, p.target) : d.leaveEditor(() => pick.palettePick(kind, arg, p.target))), `Palette ${kind}`);
      case 'tags':
        if (kind === 'tag') await d.run('task.setTags', { toggle: arg }, p.target); // [CMD-25] for one task or several
        else if (kind === 'add') await d.run('task.setTags', { add: JSON.parse(arg) as string[] }, p.target); // [CMD-34]
        return;
      case 'property': {
        const property = findProperty(s, value, { flagged: false, hidden: false })?.id; // the pick's text, as an id the schema shows
        state.picker = { kind: 'property-value', target: p.target, ...(property ? { property } : {}) };
        return;
      }
      case 'property-value': {
        const prop = p.property && findProperty(s, p.property, { flagged: false, hidden: false });
        if (prop) await pick.pickPropertyValue(p, prop, value);
        return;
      }
      default: // a date, a sidebar group, Move to…: a new kind doesn't type-check here until it has its case
        state.picker = null;
        await pick.runClosing(picker, { kind, arg, value }, p.target);
    }
  }

  /** A command's picker, whose kind names what its pick runs (ADR 064); a property's id goes straight to its values. */
  function openFor(kind: PickerKind, target: Target, property?: PropId) {
    return kind === 'property' && property ? openPicker('property-value', target, { property }) : openPicker(kind, target);
  }

  d.onRefresh(async () => {
    if (state.picker) await loadPickerLists(state.picker.kind, state.picker.target);
  });
  return { openPicker, openFor, pickerProps: () => pickerProps(d), onPick };
}
