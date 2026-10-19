// Settings ([UI-22], [UI-58], [PROP-03], [PROP-04], [UI-65]; ADR 112): opening it, each list's selection
// and keys ([UI-74]), and what its panels' fields and buttons run. Settings → Properties is
// `property-settings.ts`; the tag list, which more than Settings shows, is `tag-list.ts`, passed in.
import type { PropId } from '@cinnabar/filter';
import { allProperties, chipDefaultNote, groupingOf, propertyForP, viewPlaceText, viewProblems, viewSections, type Schema, type View } from '@cinnabar/core';
import { INHERITABLE_FIELDS } from '@cinnabar/filter';
import { viewSummary, type EditableProperty, type RunCommand, type SettingsSection, type SettingsView, type SettingsViewGroup } from '@cinnabar/ui/logic';
import { computed } from 'vue';
import { propertySettings, selectedKey } from './property-settings';
import type { SectionDeps } from '../runner';
import { onView, type Target } from '../target';
import type { AppState } from './app-state';

export interface SettingsDeps extends SectionDeps {
  state: AppState;
  schema: () => Schema | null;
  /** [CMD-51] A screen in the list's place (`screens.ts`, ADR 127). */
  showScreen: (screen: 'settings') => void;
  enqueue: (job: () => Promise<void>, name: string) => Promise<void>;
  /** Opens a view in the list, and the view editor on one (`returnTo: 'settings'` comes back here, [UI-58]). */
  openView: (id: string) => Promise<void>;
  openViewEditor: (viewId: string | null, o: { returnTo: 'settings' }) => Promise<void>;
  /** A control's click (ADR 101): Settings → Views runs a view's command as if that view were open (ADR 104). */
  runControl: RunCommand;
  /** A view's ⌘ number as shown ([CMD-45]). */
  jumpKey: (id: string) => string | undefined;
  /** [UI-40] Reads whether the browser keeps the data, for Settings → Data. */
  readKeeping: () => Promise<void>;
  /** The one tag list (R-11): Settings → Tags loads it and moves through it. */
  tags: { load: () => Promise<void>; move: (delta: number) => Promise<void> };
}

/** [UI-58] Settings → Views: every view, its selection, and what its buttons run. */
function viewsPanel(d: SettingsDeps) {
  const { state } = d;
  /** Yours by sidebar group, pinned or not, then the built-in ones, laid out as the sidebar is ([CMD-45]). */
  const settingsViews = computed<SettingsViewGroup[]>(() => {
    const s = d.schema();
    if (!s) return [];
    const { builtin, sections } = viewSections(state.views, state.groups);
    // Where a view sits: its sidebar group and ⌘ number, or a built-in one's ⌘ number (ADR 068).
    const row = (v: View, place: Parameters<typeof viewPlaceText>[0]): SettingsView => ({
      id: v.id, name: v.name, summary: viewSummary(viewProblems(s, v)[0], v.filter, s.filter, groupingOf(v)), builtin: v.is_builtin, pinned: v.pinned, where: viewPlaceText(place, d.jumpKey(v.id)),
    });
    return [
      ...sections.map((x) => ({ name: x.name, views: x.views.map((v) => row(v, x)) })),
      { name: 'Built-in', builtin: true, views: builtin.map((v) => row(v, 'builtin')) },
    ];
  });
  /** [UI-74] The selected view. */
  const cursor = d.listCursor({ items: () => settingsViews.value.flatMap((g) => g.views.map((v) => v.id)), selected: () => state.settings.selectedViewId, choose: (id) => (state.settings.selectedViewId = id) });
  /** A view in Settings as a command's target, as if it were open; none once it is gone. */
  const viewTarget = (viewId: string): Target | undefined => {
    const v = state.views.find((x) => x.id === viewId);
    return v && onView(v);
  };
  const actions = {
    edit: (id: string) => d.enqueue(async () => {
      await d.openView(id);
      await d.openViewEditor(id, { returnTo: 'settings' });
    }, 'view.edit'),
    create: () => d.enqueue(() => d.openViewEditor(null, { returnTo: 'settings' }), 'view.new'), // "New view" (ADR 127)
    pin: (id: string, pinned: boolean) => d.runControl(pinned ? 'view.pin' : 'view.unpin', { view: id }), // as if that view were open
    restore: () => d.run('view.restoreBuiltins'), // [VIEW-02]
  };
  return { settingsViews, cursor, viewTarget, actions };
}

/** [PROP-03] [PROP-04] [PROP-17] Settings → Properties: the list's rows and the panel. */
function propertiesPanel(d: SettingsDeps) {
  /** [PROP-13] The views that choose their own chips, named in the panel's note (ADR 100). */
  const chosenChipViews = computed(() => d.state.views.filter((v) => v.chips === 'chosen').map((v) => v.name));
  const editableProperties = computed<EditableProperty[]>(() => {
    const s = d.schema();
    return (s ? allProperties(s) : []).map((p): EditableProperty => ({
      id: p.id, key: p.key, name: p.name, type: p.type, show_as_chip: p.show_as_chip, chipNote: chipDefaultNote(p, chosenChipViews.value), inherited: p.inherited, setWithP: !!s && propertyForP(s)?.id === p.id, ...(p.problem ? { problem: p.problem } : {}), ...(p.unreadable ? { unreadable: p.unreadable } : {}),
      options: p.options.map((x) => ({ id: x.id, label: x.label, ...(x.color ? { color: x.color } : {}) })),
    }));
  });
  /** Which built-in fields are inherited. */
  const builtinInherited = computed(() => Object.fromEntries(INHERITABLE_FIELDS.map((f) => [f, d.schema()?.inherited.includes(f) ?? false])));
  const selectedPropertyKey = computed(() => selectedKey(d.schema(), d.state.settings.selectedProperty));
  const panel = propertySettings({ ...d, settings: d.state.settings });
  return { editableProperties, builtinInherited, selectedPropertyKey, panel };
}

export function createSettings(d: SettingsDeps) {
  const { state } = d;
  const views = viewsPanel(d);
  const properties = propertiesPanel(d);

  async function open(section: SettingsSection = 'general', focus?: 'device-name') {
    state.settings.deviceError = null;
    state.settings.deviceFocus = focus ? state.settings.deviceFocus + 1 : 0; // [CMD-48] a new request, or none
    d.showScreen('settings'); // [CMD-51] what belongs to the list goes, as for every screen (Q49)
    state.settings.section = section;
    if (section === 'properties') await properties.panel.reload(); // [UI-74] the one selected last, else the first
    if (section === 'views') await views.cursor.settle();
    if (section === 'tags') {
      state.settings.tagError = null;
      await d.tags.load();
    }
    if (section === 'data') await d.readKeeping(); // [UI-40] what the browser says now
  }

  /** ADR 057: what the open section shows, again, as a step of the refresh (the tag list reloads as the store's). */
  async function reload() {
    if (state.screen !== 'settings') return;
    if (state.settings.section === 'properties') await properties.panel.reload(); // R-11
    if (state.settings.section === 'views') await views.cursor.settle(); // [UI-74]
  }

  /** [UI-74] ↑ ↓ in each Settings list: resolves once the newly selected item's panel has loaded. */
  const cursors: Partial<Record<SettingsSection, (delta: number) => Promise<void>>> = {
    views: async (delta) => void (await views.cursor.move(delta)), tags: d.tags.move, properties: async (delta) => void (await properties.panel.move(delta)),
  };

  const actions = {
    ...properties.panel.actions,
    setInherited: async (field: string, inherited: boolean) => {
      await d.run('settings.setInherited', { field, inherited }); // [PROP-17]
    },
    weekStart: (day: number) => d.runThen('settings.setWeekStart', { day }, {}),
    deviceName: (label: string) => d.runThen('settings.renameDevice', { label }, { field: (problem) => (state.settings.deviceError = problem), after: () => (state.settings.deviceError = null) }),
    deviceNameReset: () => void (state.settings.deviceError = null),
    exportData: () => d.run('data.export'),
    importData: async (file: File, mode: 'merge' | 'empty') => d.run('data.import', { text: await file.text(), mode }), // [EXP-08] core reads it
  };

  return {
    open, reload, cursors, actions, settingsViews: views.settingsViews, viewActions: views.actions, viewTarget: views.viewTarget,
    editableProperties: properties.editableProperties, builtinInherited: properties.builtinInherited, selectedPropertyKey: properties.selectedPropertyKey,
    /** Inside a job: [PROP-03] a property just made is selected while Settings → Properties shows (`property-created`, ADR 127). */
    propertyCreated: async (id: PropId) => {
      if (state.screen === 'settings' && state.settings.section === 'properties') await properties.panel.select(id);
    },
    // Clicks in Settings' lists are queued (ADR 055): a pending rename's or delete's follow-up can't override them.
    selectView: (id: string) => d.post(() => void (state.settings.selectedViewId = id), 'Select a view'),
  };
}
