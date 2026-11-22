// Settings ([UI-22], [UI-58], [PROP-03], [PROP-04], [UI-65]; ADR 112): opening it, each list's selection
// and keys ([UI-74]), and what its panels' fields and buttons run. Settings → Properties is
// `property-settings.ts`, Settings → Views `view-settings.ts`; the tag list, which more than Settings shows, is
// `tag-list.ts`, passed in.
import { builtinName, type PropId, INHERITABLE_FIELDS } from '@cinnabar/filter';
import { allProperties, chipDefaultNote, propertyForP, type Schema } from '@cinnabar/core';
import { type EditableProperty, type SettingsSection } from '@cinnabar/ui/logic';
import { computed } from 'vue';
import { propertySettings } from './property-settings';
import { viewsPanel, type ViewsPanelDeps } from './view-settings';
import { shownItemGone } from './settings-panel';
import type { SectionDeps } from '../runner';
import type { AppState } from './app-state';
import type { OnRefresh } from './loading';

export interface SettingsDeps extends SectionDeps, ViewsPanelDeps {
  /** ADR 159: adds this module's step to the one refresh. */
  onRefresh: OnRefresh;
  state: AppState;
  schema: () => Schema | null;
  /** [CMD-51] A screen in the list's place (`screens.ts`, ADR 127). */
  showScreen: (screen: 'settings') => void;
  enqueue: (job: () => Promise<void>, name: string) => Promise<void>;
  /** [UI-40] Reads whether the browser keeps the data, for Settings → Data. */
  readKeeping: () => Promise<void>;
  /** [UI-106] Reads the switch and what the OS says now, for Settings → Notifications, and plans as they allow. */
  readNotify: () => Promise<void>;
  /** [UI-87] P2: resolves once what the page shows now has been painted (`windowPainted`), before a panel's screen comes over its list. */
  painted: () => Promise<void>;
  /** The one tag list (R-11): Settings → Tags loads it and moves through it. */
  tags: { load: () => Promise<void>; move: (delta: number) => Promise<void> };
  /** [UI-67] Leaves the view editor first (asking about its changes), then runs `then`. */
  leaveEditor: (then: () => Promise<void>) => Promise<void> | void;
}

/**
 * [UI-87] P2 (the owner's iPhone, 2026-11-14: a swipe back to Settings → Properties showed the item opened before
 * marked, then the new one): on the phone the list is painted with the new item marked before its panel's screen and
 * history entry come, so iOS's back-swipe picture of the list marks it, as `openView` and `openTaskNow` do.
 */
async function showPanel(d: Pick<SettingsDeps, 'state' | 'painted'>) {
  if (!d.state.phone) return;
  await d.painted();
  d.state.settings.phoneScreen = 'panel';
}

/** [PROP-03] [PROP-04] [PROP-17] Settings → Properties: the list's rows and the panel. */
function propertiesPanel(d: SettingsDeps) {
  /** [PROP-13] The views that choose their own chips, named in the panel's note (ADR 100). */
  const chosenChipViews = computed(() => d.state.views.filter((v) => v.chips === 'chosen').map((v) => v.name));
  const editableProperties = computed<EditableProperty[]>(() => {
    const s = d.schema();
    return (s ? allProperties(s) : []).map((p): EditableProperty => ({
      id: p.id,
      key: p.key,
      name: p.name,
      type: p.type,
      show_as_chip: p.show_as_chip,
      chipNote: chipDefaultNote(p, chosenChipViews.value),
      inherited: p.inherited,
      setWithP: !!s && propertyForP(s)?.id === p.id,
      ...(p.problem ? { problem: p.problem } : {}),
      ...(p.unreadable ? { unreadable: p.unreadable } : {}),
      options: p.options.map((x) => ({ id: x.id, label: x.label, ...(x.color ? { color: x.color } : {}) })),
    }));
  });
  /** Which built-in fields are inherited. */
  const builtinInherited = computed(() =>
    Object.fromEntries(INHERITABLE_FIELDS.map((f) => [f, d.schema()?.inherited.includes(f) ?? false])),
  );
  const builtinChips = computed(() =>
    Object.fromEntries((d.schema()?.builtinChips ?? []).map((c) => [c.key, c.show_as_chip])),
  ); // [PROP-13] ADR 190
  /** [PROP-13] ADR 206: the sentence under a built-in field's chip box, as a property's. */
  const builtinChipNotes = computed(() =>
    Object.fromEntries(
      (d.schema()?.builtinChips ?? []).map((c) => [
        c.key,
        chipDefaultNote({ name: builtinName(c.key), show_as_chip: c.show_as_chip }, chosenChipViews.value),
      ]),
    ),
  );
  const panel = propertySettings({ ...d, settings: d.state.settings, shownItemGone: () => shownItemGone(d.state) });
  return { editableProperties, builtinInherited, builtinChips, builtinChipNotes, panel };
}

/** Opening Settings at a section, and what the open section shows read again. */
function settingsOpening(
  d: SettingsDeps,
  views: ReturnType<typeof viewsPanel>,
  properties: ReturnType<typeof propertiesPanel>,
) {
  const { state } = d;
  /** Settings, at `section`; with none, General, which the phone shows under the list of sections ([UI-87], D74). */
  async function open(asked?: SettingsSection, focus?: 'device-name') {
    const section = asked ?? 'general';
    state.settings.deviceError = null;
    state.settings.deviceFocus = focus ? state.settings.deviceFocus + 1 : 0; // [CMD-48] a new request, or none
    d.showScreen('settings'); // [CMD-51] what belongs to the list goes, as for every screen (Q49)
    state.settings.section = section;
    state.settings.phoneScreen = asked === undefined ? 'sections' : 'section';
    if (section === 'properties') await properties.panel.reload(); // [UI-74] the one selected last, else the first
    if (section === 'views') {
      views.opened(); // [UI-58] no group name refused yet, no field asked for
      await views.cursor.settle();
    }
    if (section === 'tags') {
      state.settings.tagError = null;
      await d.tags.load();
    }
    if (section === 'data') await d.readKeeping(); // [UI-40] what the browser says now
    if (section === 'notifications') await d.readNotify(); // [UI-106] what the OS says now
  }

  /** ADR 057: what the open section shows, again, as a step of the refresh (the tag list adds its own). */
  async function reload() {
    if (state.screen !== 'settings') return;
    if (state.settings.section === 'properties') await properties.panel.reload(); // R-11
    if (state.settings.section === 'views') await views.cursor.settle(); // [UI-74]
  }
  return { open, reload };
}

/** What the panels' fields and buttons run. */
function panelActions(
  d: SettingsDeps,
  properties: ReturnType<typeof propertiesPanel>,
  views: ReturnType<typeof viewsPanel>,
) {
  const { state } = d;
  /**
   * [UI-87] A click on a Settings list's item: it selects it, then, on the phone, shows its panel's screen over the
   * list, in the queue after the selection (D74). ↑ ↓ only select.
   */
  const opensPanel =
    <A extends unknown[]>(select: (...a: A) => void) =>
    (...a: A) => {
      select(...a);
      d.post(() => showPanel(d), 'Show the panel');
    };

  const actions = {
    ...properties.panel.actions,
    ...views.actions,
    select: opensPanel(properties.panel.actions.select),
    selectBuiltin: opensPanel(properties.panel.actions.selectBuiltin), // ADR 206: as a property's, on the phone its panel's screen
    deviceName: (label: string) =>
      d.runThen(
        'settings.renameDevice',
        { label },
        {
          field: (problem) => (state.settings.deviceError = problem),
          after: () => (state.settings.deviceError = null),
        },
      ),
    deviceNameReset: () => void (state.settings.deviceError = null),
    closeTextSize: () => d.post(() => void (state.textSizePanel = false), 'Close the text size panel'), // [UI-94]
  };
  return { opensPanel, actions };
}

export function createSettings(d: SettingsDeps) {
  const { state } = d;
  const views = viewsPanel(d);
  const properties = propertiesPanel(d);

  const { open, reload } = settingsOpening(d, views, properties);
  d.onRefresh('Settings', reload); // R-11 [UI-74]

  /** [UI-74] ↑ ↓ in each Settings list: resolves once the newly selected item's panel has loaded. */
  const cursors: Partial<Record<SettingsSection, (delta: number) => Promise<void>>> = {
    views: async (delta) => void (await views.cursor.move(delta)),
    tags: d.tags.move,
    properties: async (delta) => void (await properties.panel.move(delta)),
  };

  const { opensPanel, actions } = panelActions(d, properties, views);

  return {
    open,
    cursors,
    actions,
    settingsViews: views.settingsViews,
    ui: {
      openSettings: (section?: SettingsSection, focus?: 'device-name') => d.leaveEditor(() => open(section, focus)),
      // [UI-58] [CMD-62] a group's name field (null: the new group's), focused, in Settings → Views
      editSidebarGroup: (id: string | null) =>
        d.leaveEditor(async () => {
          await open('views');
          if (id !== null) {
            views.select(id);
            await views.cursor.settle();
            await showPanel(d);
          }
          state.settings.groupFocus = { id, n: state.settings.groupFocus.n + 1 }; // taken once (`groupFocusTaken`)
        }),
      openTextSize: () => void (state.textSizePanel = true), // [UI-94] over the screen it was opened on
    },
    editableProperties: properties.editableProperties,
    builtinInherited: properties.builtinInherited,
    builtinChips: properties.builtinChips,
    builtinChipNotes: properties.builtinChipNotes,
    /** Inside a job: [PROP-03] a property just made is selected while Settings → Properties shows (`property-created`, ADR 127). */
    propertyCreated: async (id: PropId) => {
      if (state.screen !== 'settings' || state.settings.section !== 'properties') return;
      await properties.panel.select(id);
      await showPanel(d); // [UI-87] its panel, to name it
    },
    groupCreated: views.groupCreated, // [UI-58]
    // Clicks in Settings' lists are queued (ADR 055): a pending rename's or delete's follow-up can't override them.
    selectViewsItem: opensPanel((id: string) => d.post(() => views.select(id), 'Select a view or a sidebar group')),
    opensPanel,
  };
}
