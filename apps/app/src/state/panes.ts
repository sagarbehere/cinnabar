// The side pane (ADR 112): what it shows for one task ([UI-05], [UI-44]) or several ([UI-51]), whether it
// shows anything ([CMD-50]), opening and closing it, and Filter syntax in its place ([UI-60]).
import {
  bulkRepeatRow,
  dateSources,
  flagsAsRead,
  followParentText,
  isLiveTask,
  repeatRow,
  localIsoDate,
  namesUnknownOption,
  propertyForP,
  shownDate,
  taskFooterText,
  type Clock,
  type CommandId,
  type Schema,
  type DecodedTask,
  type ShownDate,
} from '@cinnabar/core';
import {
  DATE_FIELDS,
  FLAG_FIELDS,
  formatShortDate,
  type DateField,
  type FlagField,
  type TaskKind,
} from '@cinnabar/filter';
import { formatAgo, paneDate, propertyDatePaneValue, propertyPaneValue, type PaneDate } from '@cinnabar/ui/logic';
import { computed, watch, type ComputedRef, type ShallowRef } from 'vue';
import type { AppState } from './app-state';

export interface PaneDeps {
  state: AppState;
  schema: ShallowRef<Schema | null>;
  clock: Clock;
  /** The one selected task, loaded (the selection's). */
  detailTask: ComputedRef<DecodedTask | undefined>;
  /** [UI-103] R-425: whether the registry offers a command on what is selected now, as the palette and the menus ask it (`commandsOn`). */
  offers: (id: CommandId) => boolean;
  /** [CMD-26] Whether Complete / reopen would reopen them (`selection.ts`). */
  allSelectedDone: ComputedRef<boolean>;
  /** [UI-122] What the selection's words name (`selection.ts`). */
  selectedKind: ComputedRef<TaskKind>;
}

/** [UI-98] A date as a pane shows it, in the time format; none without one. */
const paneDateOf = (d: PaneDeps, s: Schema, shown: ShownDate | null) =>
  shown && paneDate(shown, d.state.today, s.timeFormat);

/** [UI-53] OQ-21: whether a task is still live, by the schema read last: a pane saves typed text only then (review F1 of be2359a, R-358). */
const liveIn =
  (d: PaneDeps) =>
  (id: string): boolean =>
    d.schema.value !== null && isLiveTask(d.schema.value, id);

/** [UI-51] The pane for several selected tasks: shared values, "Mixed" where they differ, from the selection's summary (R-319). */
function bulkPane(d: PaneDeps) {
  const { state } = d;
  const live = liveIn(d);
  return computed(() => {
    const sum = state.summary;
    const s = d.schema.value;
    if (state.selection.length < 2 || !s || !sum) return null;
    const tags = sum.tags.value;
    return {
      count: state.selection.length,
      ids: [...state.selection],
      live,
      allDone: d.allSelectedDone.value,
      kind: d.selectedKind.value,
      kindMixed: sum.kindMixed,
      dates: DATE_FIELDS.map((field) => ({
        field,
        mixed: sum.dates[field].mixed,
        value: paneDateOf(d, s, sum.dates[field].value),
      })),
      // [UI-51] ADR 151: each flag's own setting, shared or Mixed; following the parent names no value (each has its own).
      flags: FLAG_FIELDS.map((field) => ({
        field,
        mixed: sum.flags[field].mixed,
        own: sum.flags[field].value,
        follow: followParentText(null),
      })),
      repeat: bulkRepeatRow(sum.repeat, d.offers('task.setRepeat')), // [UI-103] R-425: as the palette offers it
      tags: { mixed: sum.tags.mixed, text: tags?.length ? tags.map((t) => `#${t}`).join(' ') : null },
      properties: s.properties.map((p) => {
        const at = { timeZone: d.clock.timeZone, timeFormat: s.timeFormat };
        if (p.type === 'date') {
          // [PROP-27] D149: its shared day, time and zone line, as the detail pane's (R-465)
          const { mixed, value } = sum.propertyDates[p.key] ?? { mixed: false, value: null };
          return {
            id: p.id,
            name: p.name,
            type: p.type,
            value: value?.day ?? null,
            ...propertyDatePaneValue(value, s.timeFormat),
            unknown: false,
            setWithP: p === propertyForP(s),
            mixed,
          };
        }
        const { mixed, value } = sum.properties[p.key] ?? { mixed: false, value: null };
        return {
          id: p.id,
          name: p.name,
          type: p.type,
          value,
          ...propertyPaneValue({ [p.key]: value }, p, at),
          unknown: namesUnknownOption(p, value),
          setWithP: p === propertyForP(s),
          mixed,
        };
      }),
    };
  });
}

/** [UI-44] Where a task's inherited dates and flags come from, and each flag's own setting: core's reading, titled. */
function inheritance(t: DecodedTask, s: Schema) {
  const titleOf = (from: string | undefined) => from && (s.filter.tasks?.titleOf(from) ?? 'a parent task');
  const sources = dateSources(t, s);
  const flags = flagsAsRead(t, s);
  return {
    // [UI-44] where inherited values come from
    inherited: Object.fromEntries(DATE_FIELDS.flatMap((f) => (sources[f] ? [[f, titleOf(sources[f])]] : []))),
    // [UI-44] ADR 151: `follow` names what following the parent gives, also while the task holds its own value.
    flags: Object.fromEntries(
      FLAG_FIELDS.map((f) => {
        const { own, value, from, parent } = flags[f];
        return [f, { own, effective: value, from: titleOf(from), follow: followParentText(parent) }];
      }),
    ) as Record<FlagField, { own: boolean | null; effective: boolean; from?: string; follow: string }>,
  };
}

/** The detail pane for one task. */
function detailPane(d: PaneDeps) {
  const { state } = d;
  const live = liveIn(d);
  return computed(() => {
    const t = d.detailTask.value;
    const s = d.schema.value;
    if (!t || !s) return null;
    return {
      live,
      task: {
        id: t.id,
        title: t.title,
        notes: t.notes,
        status: t.status,
        kind: t.kind,
        tags: [...t.tags],
        dates: Object.fromEntries(
          DATE_FIELDS.map((f) => [f, paneDateOf(d, s, shownDate(t, f, d.clock.timeZone))]),
        ) as Record<DateField, PaneDate | null>,
        // [UI-05] the created date in the clock's zone
        footer: taskFooterText({
          created: formatShortDate(localIsoDate(t.created_at, d.clock.timeZone), state.today),
          updatedBy: t.updated_by ?? '',
          updatedAgo: formatAgo(t.updated_at, d.clock.now()),
        }),
        ...inheritance(t, s),
        // [UI-103] its dates as the pane's; a series' title while it is live
        repeat: repeatRow(t, {
          clock: d.clock,
          seriesTitle: (id) => (live(id) ? (s.filter.tasks?.titleOf(id) ?? '') : undefined),
          picks: d.offers('task.setRepeat'),
          workdays: s.workdays,
        }),
      },
      breadcrumb: [...(t.ancestor_ids ?? [])].reverse().map((id) => s.filter.tasks?.titleOf(id) ?? ''),
      properties: s.properties.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        value: t[p.key],
        ...propertyPaneValue(t, p, { timeZone: d.clock.timeZone, timeFormat: s.timeFormat }),
        unknown: namesUnknownOption(p, t[p.key]),
        setWithP: p === propertyForP(s),
      })),
    };
  });
}

export function createPanes(d: PaneDeps) {
  const { state } = d;
  const bulk = bulkPane(d);
  const detail = detailPane(d);

  /**
   * [CMD-50] [UI-60] What the side pane shows: several tasks, one task's details, Filter syntax on the list,
   * or nothing. The one place it is worked out: App.vue draws it, and `paneShown` asks it (R-69).
   */
  const pane = computed(() => {
    if (state.detailOpen && bulk.value) return { kind: 'bulk' as const, bulk: bulk.value };
    if (state.detailOpen && detail.value) return { kind: 'detail' as const, detail: detail.value };
    return state.helpPane === 'syntax' && state.screen === 'list' ? { kind: 'syntax' as const } : null;
  });

  /** [CMD-50] The side pane shows something. */
  const paneShown = () => pane.value !== null;

  // [UI-60] Opening a task's details replaces a help page in the pane.
  watch(
    () => state.detailOpen,
    (open) => {
      if (open) state.helpPane = null;
    },
  );
  // [UI-119] Open only while a task is selected: a selection emptied by any path (another view, the selection mode's
  // end) closes it, before it is drawn, so the next click that selects a task doesn't bring its details back.
  watch(
    () => state.detailOpen && state.selection.length === 0,
    (orphaned) => {
      if (orphaned) state.detailOpen = false;
    },
  );

  /** The pane's UI actions (a command's, [CMD-50], [UI-60]). */
  const actions = {
    openDetail: () => {
      state.detailOpen = true;
    },
    closePane: () => void Object.assign(state, { detailOpen: false, helpPane: null }), // [CMD-50] the pane only
    showFilterSyntax: () => {
      state.detailOpen = false;
      state.helpPane = 'syntax';
    },
  };

  return { pane, paneShown, actions };
}
