// The pickers (ADR 112): what each one lists, loaded when it opens and by the refresh while it is
// open (R-11), and what a pick runs: the command its kind names, on the target it was opened for (ADR 055, ADR 064).
import { DATE_FIELD_COMMANDS, DURATION_EXAMPLE, findProperty, moveToTargets, paletteTasks, parseDateInput, parseValue, SAVED_VIEWS, type CommandContext, type CommandRegistry, type CoreContext, type PropertyDef, type Schema } from '@cinnabar/core';
import { builtinName, isDateField, startOfNextWeek, type PropId, type TaskRow } from '@cinnabar/filter';
import { formatDayDate, tagPickerItems, THEME_CHOICES, typedValueItems, type PickerItem, type PickValue, type ThemePreference } from '@cinnabar/ui/logic';
import type { ComputedRef, ShallowRef } from 'vue';
import type { QueueRun, JobRun, Runner } from '../runner';
import { listFirst, type LeaveTo } from '../screen-keys';
import type { Target } from '../target';
import type { AppState, PickerKind } from './app-state';
import type { OnRefresh } from './loading';

/** R-161: what each picker's items pick (`PickValue`'s kinds); its builder lists only these, and its pick reads only these. */
type Kinds<K extends PickValue['kind']> = Extract<PickValue, { kind: K }>;
type DatePick = Kinds<'date' | 'clear'>;
interface PickOf {
  palette: Kinds<'command' | 'view' | 'task'>;
  move: Kinds<'view' | 'task' | 'top'>;
  'pin-group': Kinds<'group' | 'new-group'>;
  tags: Kinds<'tag' | 'add-tags'>;
  'show-tag': Kinds<'tag'>;
  theme: Kinds<'theme'>;
  property: Kinds<'property'>;
  'property-value': Kinds<'option' | 'set' | 'clear' | 'date'>;
}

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
  const on = (date: string): DatePick => ({ kind: 'date', date });
  const items: PickerItem<DatePick>[] = [
    { pick: on(today), label: 'Today', hint: formatDayDate(today, today) },
    { pick: on(parseDateInput('tomorrow', today, weekStart) as string), label: 'Tomorrow' },
    { pick: on(startOfNextWeek(today, weekStart)), label: 'Next week' }, // ADR 072
    { pick: { kind: 'clear' }, label: 'Clear' },
  ];
  const extra = (q: string): PickerItem<DatePick>[] => {
    if (!q.trim()) return [];
    const date = parseDateInput(q, today, weekStart);
    return date ? [{ pick: on(date), label: formatDayDate(date, today), hint: q }] : [];
  };
  return { title, placeholder: 'tmrw, next fri, oct 5…', items, extra, calendar: { value: typeof value === 'string' ? value : null, today, weekStart } };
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

/** A property's values for the tasks the picker was opened for. */
function propertyValuePicker(d: PickerDeps, prop: PropertyDef, ids: readonly string[]) {
  if (prop.type === 'select' || prop.type === 'multi_select') {
    // [CMD-25] Checked only when every selected task has it.
    const selected = sharedValues(d.rowsOf(ids), (r) => optionsOf(r, prop.key));
    return {
      title: prop.name, placeholder: prop.name, multi: prop.type === 'multi_select',
      items: [...prop.options.map((x) => ({ pick: { kind: 'option' as const, id: x.id }, label: x.label, checked: selected.has(x.id) })), { pick: { kind: 'clear' }, label: 'Clear' }] satisfies PickerItem<PickOf['property-value']>[],
    };
  }
  if (prop.type === 'date') return datePicker(d, prop.name, d.oneTask(ids)?.[prop.key]);
  // [PROP-21] Yes, No, Clear; no free text (ADR 071).
  if (prop.type === 'boolean') return { title: prop.name, placeholder: prop.name, items: ['Yes', 'No', 'Clear'].map((l): PickerItem<PickOf['property-value']> => ({ pick: l === 'Clear' ? { kind: 'clear' } : { kind: 'set', text: l }, label: l })) };
  return {
    title: prop.name, placeholder: prop.type === 'duration' ? DURATION_EXAMPLE : prop.name, items: [{ pick: { kind: 'clear' }, label: 'Clear' }] satisfies PickerItem<PickOf['property-value']>[],
    extra: (q: string): PickerItem<PickOf['property-value']>[] => typedValueItems(prop, q), // [PROP-20] [PROP-21]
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
      return { title: 'Show tag…', placeholder: 'Tag', items: d.tagNames.value.map((t): PickerItem<PickOf['show-tag']> => ({ pick: { kind: 'tag', tag: t }, label: `#${t}` })) };
    case 'theme': // [CMD-49]
      return { title: 'Theme', placeholder: 'Theme', items: THEME_CHOICES.map((c): PickerItem<PickOf['theme']> => ({ pick: { kind: 'theme', theme: c.value }, label: c.label, checked: c.value === d.themePreference() })) };
    case 'move': return movePicker(d);
    case 'property':
      return { title: 'Set a property', placeholder: 'Property', items: s.properties.map((x): PickerItem<PickOf['property']> => ({ pick: { kind: 'property', id: x.id }, label: x.name, hint: x.type })) };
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
  async function palettePick(pick: PickOf['palette'], target: Target) {
    if (pick.kind === 'command') return d.runNow(pick.id, { target, by: 'palette' });
    if (listFirst(state.screen, undefined, 'palette')) d.closeScreen();
    if (pick.kind === 'view') return d.openView(pick.id);
    await d.loadRows([pick.id]);
    d.openTaskNow(pick.id);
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

  /** The pickers that close on a pick and run their one command (ADR 064): a date, a sidebar group, Move to…, a tag's tasks, the theme. */
  function runClosing(p: OpenPicker, pick: PickValue) {
    const picker = p.kind;
    if (isDateField(picker)) {
      const date = pick as DatePick;
      return d.run(DATE_FIELD_COMMANDS[picker].command, { date: date.kind === 'clear' ? null : date.date }, p.target);
    }
    switch (picker) {
      case 'pin-group': {
        const g = pick as PickOf['pin-group'];
        return d.run('task.pinAsView', g.kind === 'new-group' ? { newGroup: g.name } : { groupId: g.id }, p.target);
      }
      case 'move': {
        const to = pick as PickOf['move'];
        return d.run('task.moveTo', to.kind === 'view' ? { view: to.id } : to.kind === 'top' ? { task: null } : { task: to.id }, p.target);
      }
      case 'show-tag': return d.run('tag.show', { tag: (pick as PickOf['show-tag']).tag }, p.target); // [CMD-35]
      case 'theme': return d.run('settings.setTheme', { theme: (pick as PickOf['theme']).theme }, p.target); // [CMD-49]
    }
  }

  return { palettePick, pickPropertyValue, runClosing };
}

/** [PROP-20] [PROP-21] The value a pick sets on a property, by its type's one reader; undefined when typed text isn't one. */
function valueOf(prop: PropertyDef, pick: PickOf['property-value']): unknown {
  switch (pick.kind) {
    case 'clear': return null;
    case 'option': return pick.id;
    case 'date': return pick.date;
    case 'set': return parseValue(prop, pick.text);
  }
}

export function createPickers(d: PickerDeps) {
  const { state } = d;
  const pick_ = pickHandlers(d);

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

  /**
   * R-161: a pick from the open picker's list. The dialog hands back the `PickValue` an item of that picker was made with, so
   * each case reads it as that picker's kinds (`PickOf`): the one place the open picker and its pick are joined.
   */
  async function onPick(value: PickValue) {
    const p = state.picker;
    const s = d.schema.value;
    if (!p || !s) return;
    // Every picker but the palette runs the command its kind names (ADR 064, ADR 138).
    switch (p.kind) {
      case 'palette': {
        const pick = value as PickOf['palette'];
        state.picker = null;
        return d.enqueue(() => (pick.kind === 'command' && d.registry.get(pick.id)?.screen === 'stays' ? pick_.palettePick(pick, p.target) : d.leaveEditor(() => pick_.palettePick(pick, p.target))), `Palette ${pick.kind}`);
      }
      case 'tags': {
        const pick = value as PickOf['tags'];
        return d.run('task.setTags', pick.kind === 'tag' ? { toggle: pick.tag } : { add: [...pick.tags] }, p.target); // [CMD-25] [CMD-34] for one task or several
      }
      case 'property': {
        const property = findProperty(s, (value as PickOf['property']).id, { flagged: false, hidden: false })?.id; // as the schema shows it now
        state.picker = { kind: 'property-value', target: p.target, ...(property ? { property } : {}) };
        return;
      }
      case 'property-value': {
        const prop = p.property && findProperty(s, p.property, { flagged: false, hidden: false });
        if (prop) await pick_.pickPropertyValue(p, prop, value as PickOf['property-value']);
        return;
      }
      default: // a date, a sidebar group, Move to…, a tag's tasks, the theme: a new kind doesn't type-check in runClosing until it has its case
        state.picker = null;
        await pick_.runClosing(p, value);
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
