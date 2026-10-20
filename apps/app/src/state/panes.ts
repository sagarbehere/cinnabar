// The side pane (ADR 112): what it shows for one task ([UI-05], [UI-44]) or several ([UI-51]), whether it
// shows anything ([CMD-50]), opening and closing it, and Filter syntax in its place ([UI-60]).
import { canonicalJson, followParentText, formatValue, inheritedFrom, localIsoDate, namesUnknownOption, ownValues, parentFlags, propertyForP, taskFooterText, type Clock, type Schema } from '@cinnabar/core';
import { DATE_FIELDS, FLAG_FIELDS, type DateField, type FlagField, type TaskRow } from '@cinnabar/filter';
import { formatAgo, formatShortDate } from '@cinnabar/ui/logic';
import { computed, watch, type ComputedRef, type ShallowRef } from 'vue';
import type { AppState } from './app-state';

export interface PaneDeps {
  state: AppState;
  schema: ShallowRef<Schema | null>;
  clock: Clock;
  /** The one selected task, loaded (the selection's). */
  detailTask: ComputedRef<TaskRow | undefined>;
  /** The loaded rows of the selected tasks. */
  selectedRows: ComputedRef<TaskRow[]>;
}

/** [UI-51] The pane for several selected tasks: shared values, "Mixed" where they differ. */
function bulkPane(d: PaneDeps) {
  const { state } = d;
  return computed(() => {
    const rows = d.selectedRows.value;
    const s = d.schema.value;
    if (state.selection.length < 2 || !s) return null;
    const same = (valueOf: (r: TaskRow) => unknown) => {
      const values = rows.map((r) => canonicalJson(valueOf(r) ?? null)); // the same by value, whatever the key order (R-128)
      return { mixed: new Set(values).size > 1, value: rows[0] ? valueOf(rows[0]) : null };
    };
    const date = (field: DateField) => {
      const { mixed, value } = same((r) => r[field]);
      return { field, mixed, value: typeof value === 'string' ? value : null };
    };
    const tags = same((r) => r.tags ?? []); // in order already (`tasks_v`, ORDER BY tag)
    return {
      count: state.selection.length,
      ids: [...state.selection],
      allDone: rows.length > 0 && rows.every((r) => r.status === 'done'),
      dates: DATE_FIELDS.map(date),
      // [UI-51] ADR 151: each flag's own setting, shared or Mixed; following the parent names no value (each has its own).
      flags: FLAG_FIELDS.map((field) => {
        const { mixed, value } = same((r) => ownValues(r, s)[field] ?? null);
        return { field, mixed, own: typeof value === 'boolean' ? value : null, follow: followParentText(null) };
      }),
      tags: { mixed: tags.mixed, text: (tags.value as string[] | null)?.length ? (tags.value as string[]).map((t) => `#${t}`).join(' ') : null },
      properties: s.properties.map((p) => {
        const { mixed, value } = same((r) => r[p.key]);
        return { id: p.id, name: p.name, type: p.type, value, display: formatValue(p, value, 'chip'), unknown: namesUnknownOption(p, value), setWithP: p === propertyForP(s), mixed };
      }),
    };
  });
}

/** The detail pane for one task. */
function detailPane(d: PaneDeps) {
  const { state } = d;
  return computed(() => {
    const t = d.detailTask.value;
    const s = d.schema.value;
    if (!t || !s) return null;
    const own = ownValues(t, s);
    const { fields: sources } = inheritedFrom(t, s);
    const parents = parentFlags(t);
    const sourceTitle = (f: DateField | FlagField) => {
      const from = sources[f];
      return from && (s.filter.tasks?.titleOf(from) ?? 'a parent task');
    };
    return {
      task: {
        id: t.id, title: String(t.title), notes: (t.notes as string | null) ?? null, status: t.status, do_date: (t.do_date as string | null) ?? null,
        due_date: (t.due_date as string | null) ?? null, deadline: (t.deadline as string | null) ?? null, tags: (t.tags as string[]) ?? [],
        // [UI-05] the created date in the clock's zone
        footer: taskFooterText({
          created: formatShortDate(localIsoDate(String(t.created_at), d.clock.timeZone), state.today), updatedBy: String(t.updated_by ?? ''), updatedAgo: formatAgo(String(t.updated_at), d.clock.now()),
        }),
        // [UI-44] where inherited values come from
        inherited: Object.fromEntries(DATE_FIELDS.flatMap((f) => {
          const from = sourceTitle(f);
          return from ? [[f, from]] : [];
        })),
        // [UI-44] ADR 151: `follow` names what following the parent gives, also while the task holds its own value.
        flags: Object.fromEntries(FLAG_FIELDS.map((f) => [f, { own: own[f] ?? null, effective: t[f] === true, from: sourceTitle(f), follow: followParentText(parents[f]) }])) as Record<FlagField, { own: boolean | null; effective: boolean; from?: string; follow: string }>,
      },
      breadcrumb: [...(t.ancestor_ids ?? [])].reverse().map((id) => s.filter.tasks?.titleOf(id) ?? ''),
      properties: s.properties.map((p) => ({ id: p.id, name: p.name, type: p.type, value: t[p.key], display: formatValue(p, t[p.key], 'chip'), unknown: namesUnknownOption(p, t[p.key]), setWithP: p === propertyForP(s) })),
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
  watch(() => state.detailOpen, (open) => {
    if (open) state.helpPane = null;
  });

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
