<script setup lang="ts">
// Settings: General ([UI-22]), Notifications ([UI-106], [UI-107]), Views ([UI-58]), Properties ([PROP-03], [PROP-04]), Tags ([UI-65]), Data (export/import, erasing: [UI-93]) and Sync ([UI-23], [UI-77]). Only
// preferences: Help and the Trash have their own screens (ADR 033). On the phone ([UI-87], D74) its screens stack: the
// list of sections, a section, and a list's item over its list, each with "‹" (`app.back`) at the top left.
import { WAKE_WORDS, DEVICE_NAME_KEYS, ERASE_BOX, isoDayOf, weekFrom, type Weekdays, KEEP_TITLE, NOTIFY_WORDS, OWNER_ID_NOTE, type notifyWords, SYNC_SETTINGS_KEYS, TIME_FORMATS, type KeepWords, type NotifyState, type SyncShown, type TimeFormat } from '@cinnabar/core';
import { WEEKDAY_NAMES } from '@cinnabar/filter';
import { computed, nextTick, provide, ref, watch } from 'vue';
import { useDraft } from '../logic/draft';
import { useCommand, useKeyText, withKey } from '../logic/key-hints';
import { bindKeys, isTextField, useFieldKeys, useKeymap } from '../logic/keymap';
import { THEME_CHOICES, type ThemePreference } from '../logic/theme';
import { textSizeText } from '../logic/text-size';
import { quarterHourChoices } from '../logic/format';
import { SETTINGS_PART, type SettingsPart } from '../logic/settings-part';
import BarBack from './BarBack.vue';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';
import SettingsBox from './SettingsBox.vue';
import CommandSwitch from './CommandSwitch.vue';
import WakeLog from './WakeLog.vue';
import SyncDot from './SyncDot.vue';
import TagSettings, { type SettingsTag } from './TagSettings.vue';
import ViewSettings from './ViewSettings.vue';
import { settingsScreensUnder, settingsScreenUnder, type SettingsPhoneScreen, type SettingsSection, type SettingsViewGroup } from '../logic/screens';

const SECTIONS: [SettingsSection, string][] = [['general', 'General'], ['notifications', 'Notifications'], ['views', 'Views'], ['properties', 'Properties'], ['tags', 'Tags'], ['data', 'Data'], ['sync', 'Sync']];

/** The two ways to import, each with a button that opens a file chooser. */
const IMPORTS: ['merge' | 'empty', string, string][] = [
  ['merge', 'Import and merge', 'Adds what’s missing and updates only rows that are newer in the file.'],
  ['empty', 'Import into an empty account', 'Only into an account without tasks. Restores everything as it was, ids and creation times included.'],
];
/** [UI-98] The time format's choices as Settings names them. */
const TIME_FORMAT_NAMES: Record<TimeFormat, string> = { '24h': '24-hour', '12h': '12-hour' };
const fileInputs: Partial<Record<'merge' | 'empty', HTMLInputElement | null>> = {};

const props = defineProps<{
  section: SettingsSection;
  /** [UI-87] On the phone, which of its screens is on top; null on the desktop, which shows the tabs and a section. */
  phoneScreen?: SettingsPhoneScreen | null | undefined;
  weekStart: number;
  /** [DATA-62] The Workdays, on every device. */
  workdays: Weekdays;
  /** [UI-98] Times shown 24- or 12-hour, on every device. */
  timeFormat: TimeFormat;
  /** [UI-106] The morning summary's time, `HH:MM`, on every device. */
  morningTime: string;
  /** [UI-106] This device's notifications: the switch, what the OS says, its words naming that OS, whether the plan is full; null in a browser ([UI-107]). */
  notify: { state: NotifyState; switchOn: boolean; full: boolean; words: ReturnType<typeof notifyWords> } | null;
  /** [UI-113] The wake log's lines, newest first, on iOS; null elsewhere. */
  wakes?: readonly string[] | null;
  theme: ThemePreference;
  /** [UI-94] This device's text size, in pixels. */
  textSize: number;
  /** [UI-22] This device's name, why a typed one wasn't kept, and a request to focus its field ([CMD-48]): each new value but 0 focuses it. */
  deviceName: string;
  deviceError?: string | null | undefined;
  deviceFocus?: number | undefined;
  views?: SettingsViewGroup[] | undefined;
  /** [UI-58] The view selected in the Views section. */
  selectedViewId?: string | null | undefined;
  /** [UI-65] Settings → Tags. */
  tags?: readonly SettingsTag[] | undefined;
  selectedTag?: string | null | undefined;
  tagViews?: readonly string[] | undefined;
  tagError?: string | null | undefined;
  /** [UI-23] [SYNC-19] Settings → Sync: this device's relay; null, local-only. */
  relay?: string | null | undefined;
  /** [UI-77] While it syncs: its status, as core words it ([UI-76]), and this account's id, the relay's owner id. */
  sync?: SyncShown | undefined;
  accountId?: string | undefined;
  /** [UI-78] Sync is paused on this device. */
  paused?: boolean | undefined;
  /** [UI-82] Which build this window runs, as core words it (ADR 150). */
  version?: string | undefined;
  /** [UI-40] In a browser: whether it keeps the data, as core words it (ADR 148); absent in a native app. */
  keep?: KeepWords | null | undefined;
}>();
const emit = defineEmits<{
  section: [section: SettingsSection];
  /** [UI-113] *Copy* under *Background wakes*. */
  'copy-wakes': [];
  'device-name': [name: string];
  'device-name-reset': [];
  'view-select': [id: string];
  'tag-select': [tag: string];
  'tag-rename': [from: string, to: string, merge: boolean];
  /** [UI-77] *Copy* beside the owner id, or its key (`SYNC_SETTINGS_KEYS`). */
  'copy-owner-id': [];
}>();

/** [UI-87] The open section's name, the phone's title for it and for "‹" over its items. */
const sectionName = computed(() => SECTIONS.find(([k]) => k === props.section)?.[1]);
/** [UI-22] [DATA-62] The Workdays row: the week's days from its start, each with whether it is one. */
const week = computed(() => weekFrom(props.weekStart).map((code) => ({ code, name: WEEKDAY_NAMES[isoDayOf(code) - 1] as string, on: props.workdays.includes(code) })));
/** [UI-87] R-279: what each phone screen draws of a list and its panel (the desktop draws both), and its title (an item's is its panel's own). */
const PHONE_PART: Record<SettingsPhoneScreen, SettingsPart> = { sections: 'both', section: 'list', panel: 'panel' };
const phoneTitles = computed<Record<SettingsPhoneScreen, string | undefined>>(() => ({ sections: 'Settings', section: sectionName.value, panel: undefined }));
const phoneTitle = (s: SettingsPhoneScreen) => phoneTitles.value[s];
/** The screen under the one shown: "‹" names it. */
const under = computed(() => (props.phoneScreen ? settingsScreenUnder(props.phoneScreen) : undefined));
provide(SETTINGS_PART, () => (props.phoneScreen ? PHONE_PART[props.phoneScreen] : 'both'));

/**
 * [UI-87] R-276: a Settings screen coming up on the phone takes the focus, so the keys and a screen reader go on from it:
 * a deeper one at its "‹", before its contents; going back, at what it showed (the item, or the section).
 */
const root = ref<HTMLElement>();
const backControl = ref<{ focus: () => void }>();
watch(() => props.phoneScreen, async (now, was) => {
  if (!now || !was || now === was) return;
  await nextTick();
  if (isTextField(document.activeElement)) return; // a field asked for has it (*Rename this device…*, review F1 of 92fe8b0)
  if (settingsScreensUnder(now) > settingsScreensUnder(was)) backControl.value?.focus();
  // back to a section's list, its `SettingsList` focuses the item (R-285); back to the sections, the section row here
  else if (now === 'sections') root.value?.querySelector<HTMLElement>(`.section-row[data-section="${props.section}"]`)?.focus();
});

// ADR 164: the selects and the file choosers run their commands with what was chosen.
const { run } = useCommand();
async function onImport(e: Event, mode: 'merge' | 'empty') {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) run('data.import', { args: { text: await file.text(), mode } }); // [EXP-08] core reads it
}
const keyText = useKeyText();
/** [UI-61] [UI-77] *Copy*'s tooltip, with its key. */
const copyTitle = computed(() => withKey('Copy owner id', keyText(SYNC_SETTINGS_KEYS.copyOwnerId))); // [UI-86] follows the glyphs

// [UI-77] Its key (Mod+C) copies the owner id on Settings → Sync, while no text is selected (then it copies that, as anywhere).
// The copy starts in the key's own handler: a browser allows it only while the key or click is being handled.
useKeymap(
  { layer: 'screen', run: bindKeys(SYNC_SETTINGS_KEYS, { copyOwnerId: () => (document.getSelection()?.isCollapsed === false ? undefined : () => emit('copy-owner-id')) }) },
  () => props.section === 'sync' && Boolean(props.relay),
);

// [UI-22] [UI-53] The name's draft follows the saved name, except while it is being typed, when a saved name
// that says the same (the typed one, trimmed) still replaces it (`useDraft`, R-79).
const nameField = ref<HTMLInputElement | null>(null);
const nameDraft = useDraft({
  source: () => props.deviceName,
  save: (text) => {
    if (text !== props.deviceName) emit('device-name', text);
  },
  sameText: (typed, stored) => typed.trim() === stored,
});
// [CMD-48] The name field's keys (ADR 102): Enter keeps the name, Esc puts back the saved one.
useFieldKeys('field', () => nameField.value, bindKeys(DEVICE_NAME_KEYS, { keep: () => nameDraft.save, putBack: () => resetName }));
watch(() => props.deviceFocus, async (request) => {
  if (!request) return;
  await nextTick();
  nameField.value?.focus();
  nameField.value?.select();
}, { immediate: true });
/** `Esc` puts back the saved name; with nothing to put back, it goes on and closes Settings as anywhere else ([CMD-28]). */
function resetName() {
  if (nameDraft.text.value === props.deviceName && !props.deviceError) return false;
  nameDraft.reset();
  emit('device-name-reset');
}
/** The theme menu's choice, read back through its choices (no cast). */
function onTheme(e: Event) {
  const value = (e.target as HTMLSelectElement).value;
  const choice = THEME_CHOICES.find((c) => c.value === value); // the menu offers only these
  if (choice) run('settings.setTheme', { args: { theme: choice.value } });
}
</script>

<template>
  <div ref="root" class="settings" role="region" aria-label="Settings" data-wide>
    <header v-if="phoneScreen" class="phone-top">
      <BarBack v-if="under" ref="backControl" command="app.back">{{ phoneTitle(under) }}</BarBack>
      <BarBack v-else ref="backControl" command="app.back" icon />
      <h1 v-if="phoneTitle(phoneScreen)" class="title screen-title">{{ phoneTitle(phoneScreen) }}</h1>
    </header>
    <header v-else class="top">
      <!-- [UI-64] Always "Settings", with the tabs on their own line: they never move. -->
      <div class="title-row">
        <h1 class="title screen-title">Settings</h1>
        <!-- ADR 165: the command Esc runs, closing the innermost thing open: here, Settings. -->
        <CommandButton command="detail.close" label="Close settings" icon class="close bare-button press-box"><Icon name="close" :size="18" /></CommandButton>
      </div>
      <nav class="tabs wrap-row" aria-label="Settings sections">
        <button
          v-for="[k, label] in SECTIONS"
          :key="k"
          type="button"
          class="tab nav-tab"
          :class="{ on: k === section }"
          :aria-current="k === section ? 'page' : undefined"
          @click="emit('section', k)"
        >
          {{ label }}
        </button>
      </nav>
    </header>

    <nav v-if="phoneScreen === 'sections'" class="sections" aria-label="Settings sections">
      <button v-for="[k, label] in SECTIONS" :key="k" type="button" class="section-row list-item" :data-section="k" @click="emit('section', k)">
        {{ label }}<span class="chevron" aria-hidden="true">›</span>
      </button>
    </nav>

    <div v-else class="body" :class="{ phone: phoneScreen }">
      <slot v-if="section === 'properties'" name="properties" />

      <div v-else-if="section === 'general'" class="panel">
        <label class="row">
          <span>Week starts on</span>
          <select class="form-control" :value="weekStart" aria-label="Week starts on" @change="run('settings.setWeekStart', { args: { day: Number(($event.target as HTMLSelectElement).value) } })">
            <option v-for="(d, i) in WEEKDAY_NAMES" :key="d" :value="i + 1">{{ d }}</option>
          </select>
        </label>
        <p class="note">Used by “this week”, “next week” and friends, on every device.</p>
        <!-- [UI-22] [DATA-62] ADR 210: each day its own row, so a click changes that day alone -->
        <div class="row">
          <span id="workdays-label">Workdays</span>
          <span class="wrap-row" role="group" aria-labelledby="workdays-label">
            <button
              v-for="d in week" :key="d.code" type="button" class="day-toggle" :aria-label="d.name"
              :aria-pressed="d.on ? 'true' : 'false'" :data-state="d.on ? 'on' : 'off'"
              @click="run('settings.setWorkday', { args: { day: d.code, workday: !d.on } })"
            >{{ d.name.slice(0, 3) }}</button>
          </span>
        </div>
        <p class="note">Used by repeats on a workday, on every device.</p>
        <label class="row">
          <span>Time format</span>
          <select class="form-control" :value="timeFormat" aria-label="Time format" @change="run('settings.setTimeFormat', { args: { format: ($event.target as HTMLSelectElement).value as TimeFormat } })">
            <option v-for="f in TIME_FORMATS" :key="f" :value="f">{{ TIME_FORMAT_NAMES[f] }}</option>
          </select>
        </label>
        <label class="row">
          <span>Theme</span>
          <select class="form-control" :value="theme" aria-label="Theme" @change="onTheme">
            <option v-for="c in THEME_CHOICES" :key="c.value" :value="c.value">{{ c.label }}</option>
          </select>
        </label>
        <p class="note">Only on this device.</p>
        <div class="row">
          <span>Text size</span>
          <span class="value">
            <span class="text-size">{{ textSizeText(textSize) }}</span>
            <!-- [UI-94] [CMD-54] the panel, with its slider -->
            <CommandButton command="settings.textSize" icon class="button">aA</CommandButton>
          </span>
        </div>
        <p class="note">Only on this device.</p>
        <label class="row">
          <span>This device’s name</span>
          <input
            ref="nameField" v-model="nameDraft.text.value" class="name form-control" aria-label="This device’s name" spellcheck="false" autocomplete="off"
            @focus="nameDraft.start()"
            @blur="nameDraft.end()"
          />
        </label>
        <p v-if="deviceError" class="note error" role="alert">{{ deviceError }}</p>
        <p class="note">Shown with the changes made here, as “updated by …”. Only on this device.</p>
        <div v-if="version" class="row">
          <span>Version</span>
          <span class="value version">{{ version }}</span>
        </div>
      </div>

      <!-- [UI-106] [UI-107] the switch in a native app, its words naming its OS; the browser's words instead; the morning time everywhere -->
      <div v-else-if="section === 'notifications'" class="panel">
        <template v-if="notify">
          <div class="row">
            <span>Notify on this device</span>
            <CommandSwitch :checked="notify.switchOn" label="Notify on this device" on="settings.notifyOn" off="settings.notifyOff" />
          </div>
          <p v-if="notify.state === 'refused'" class="note error" role="status">
            {{ notify.words.refused }} <CommandButton v-slot="{ label }" command="settings.notifySettings" class="button">{{ label }}</CommandButton>
          </p>
          <p class="note">{{ notify.words.line }}</p>
        </template>
        <p v-else class="note">{{ NOTIFY_WORDS.browser }}</p>
        <label class="row">
          <span>Morning summary at</span>
          <select class="form-control" :value="morningTime" aria-label="Morning summary at" @change="run('settings.setMorningTime', { args: { time: ($event.target as HTMLSelectElement).value } })">
            <option v-for="t in quarterHourChoices(morningTime, timeFormat)" :key="t.value" :value="t.value">{{ t.label }}</option>
          </select>
        </label>
        <p class="note">On every device.</p>
        <p v-if="notify?.state === 'on' && notify.full" class="note">{{ NOTIFY_WORDS.full }}</p>
        <template v-if="wakes">
          <p class="note">{{ WAKE_WORDS.line }}</p>
          <WakeLog :lines="wakes" @copy="emit('copy-wakes')" />
        </template>
      </div>

      <ViewSettings
        v-else-if="section === 'views'"
        :views="views ?? []" :selected-id="selectedViewId ?? null"
        @select="(id) => emit('view-select', id)"
      />

      <TagSettings
        v-else-if="section === 'tags'"
        :tags="tags ?? []" :selected="selectedTag ?? null" :views="tagViews ?? []" :error="tagError ?? null"
        @select="(t) => emit('tag-select', t)" @rename="(f, t, m) => emit('tag-rename', f, t, m)"
      />

      <div v-else-if="section === 'data'" class="panel">
        <div class="row">
          <span>Export</span>
          <CommandButton command="data.export" label="Export all data as JSON" class="button">Export all data as JSON</CommandButton>
        </div>
        <p class="note">Everything, including what’s in the Trash. Works offline. Keep it as a backup.</p>
        <!-- The browser's own file inputs don't look or act like buttons: a real button opens the hidden input. -->
        <div v-for="[mode, label, note] in IMPORTS" :key="mode">
          <div class="row">
            <span>{{ label }}</span>
            <button type="button" class="button" :aria-label="`${label}: choose a file`" @click="fileInputs[mode]?.click()">Choose file…</button>
            <input
              :ref="(el) => (fileInputs[mode] = el as HTMLInputElement | null)" type="file" accept="application/json,.json" class="file" :aria-label="label" tabindex="-1"
              @change="onImport($event, mode)"
            />
          </div>
          <p v-if="note" class="note">{{ note }}</p>
        </div>
        <template v-if="keep">
          <div class="row">
            <span>{{ KEEP_TITLE }}</span>
            <span class="value">
              <span :class="`keep-${keep.tone}`">{{ keep.state }}</span>
              <CommandButton v-if="keep.button" command="data.protect" :label="keep.button" class="button">{{ keep.button }}</CommandButton>
            </span>
          </div>
          <p v-for="n in keep.notes" :key="n" class="note">{{ n }}</p>
        </template>
        <!-- [UI-93] ADR 176: last in Data; Tab reaches it, as Remove sync…; it asks first. -->
        <div class="boxes">
          <SettingsBox :title="ERASE_BOX.title">
            <p>{{ ERASE_BOX.text }}</p>
            <template #action><CommandButton command="data.erase" class="button">Erase…</CommandButton></template>
          </SettingsBox>
        </div>
      </div>

      <div v-else-if="section === 'sync'" class="panel">
        <template v-if="relay">
          <div class="row">
            <span>Sync on this device</span>
            <CommandSwitch :checked="!paused" label="Sync on this device" on="sync.resume" off="sync.pause" />
          </div>
          <div class="row">
            <span>Status</span>
            <span class="value"><SyncDot v-if="sync" :tone="sync.tone" />{{ sync?.words }}</span>
          </div>
          <p v-if="sync?.upToDate || sync?.hint" class="note">{{ [sync.upToDate, sync.hint].filter(Boolean).join(' ') }}</p>
          <div class="row"><span>Relay</span><code class="relay">{{ relay }}</code></div>
          <p class="note">This device syncs through it. Each device keeps its own relay.</p>
          <div class="row">
            <span>Owner id</span>
            <span class="value"><code class="relay">{{ accountId }}</code><button type="button" class="button" :title="copyTitle" @click="emit('copy-owner-id')">Copy</button></span>
          </div>
          <p class="note">{{ OWNER_ID_NOTE }}</p>
          <div class="boxes">
            <SettingsBox title="Add a device">
              <p>Shows a code your other device scans to join this account.</p>
              <template #action><CommandButton v-slot="{ label }" command="sync.addDevice" class="button">{{ label }}</CommandButton></template>
            </SettingsBox>
            <SettingsBox title="Remove sync from this device">
              <p>Forgets the relay. This device keeps its data; to sync again, set up sync.</p>
              <template #action><CommandButton command="sync.remove" class="button">Remove sync…</CommandButton></template>
            </SettingsBox>
          </div>
        </template>
        <template v-else>
          <div class="row">
            <span>Sync is off</span>
            <CommandButton v-slot="{ label }" command="sync.setUp" class="button">{{ label }}</CommandButton>
          </div>
          <p class="note">This device keeps its data to itself. Sync this account to your other devices, or join an account you use on another device.</p>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  flex: 1;
}

.top {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 32px 40px 12px;
  border-bottom: 1px solid var(--line);
}

.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.title {
  margin: 0;
}

.tabs {
  /* `.wrap-row`: W3, a narrow Settings (an iPad upright) puts the last tabs on a second line, never past the edge */
  margin-left: -14px; /* the first tab's label lines up with the title */
}

.tab {
  padding: 0 14px;
}

.close {
  padding: 6px;
}

.body {
  flex: 1;
  min-height: 0;
  padding-top: 16px;
}

.panel {
  max-width: var(--settings-page-w);
  padding: 16px 40px;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: var(--settings-row-min-h);
  border-bottom: 1px solid var(--line);
  font-size: var(--text-body);
}

.row select,
.name {
  --field-h: 34px;

  padding: 0 12px;
  background: var(--pane);
  font-size: var(--text-field); /* [UI-32] its row's size, floored on the phone */
  cursor: pointer;
}

.file {
  display: none;
}

.boxes {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.value {
  display: flex;
  align-items: center;
  gap: 10px;
}

.text-size {
  color: var(--mute);
}

.keep-ok {
  color: var(--ok);
}

.keep-mute {
  color: var(--mute);
}

.version {
  color: var(--mute);
  font-family: var(--font-mono);
  font-size: var(--text-note);
}

.relay {
  font-family: var(--font-mono);
  font-size: var(--text-note);
}

.name {
  width: var(--settings-name-w);
  cursor: text;
}

.note {
  margin: 6px 0 18px;
  font-size: var(--text-note);
  color: var(--mute);
}

.note.error {
  margin-bottom: 0;
  color: var(--red);
}

/* [UI-87] The phone's bar and title, as a view's list has them ([UI-24]) */
.phone-top {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 4px 4px 8px;
}

.phone-top .title {
  padding: 0 12px;
}

.sections {
  display: flex;
  flex-direction: column;
  padding: 8px;
  overflow-y: auto;
}

.section-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-body);
  text-align: left;
  cursor: pointer;
}

.chevron {
  color: var(--mute);
}

.body.phone {
  display: flex;
  flex-direction: column;
  padding-top: 0;
  overflow-y: auto;
}

.body.phone .panel {
  padding: 0 16px 24px;
}
</style>
