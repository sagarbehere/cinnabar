<script setup lang="ts">
// Settings: General ([UI-22]), Views ([UI-58]), Properties ([PROP-03], [PROP-04]), Tags ([UI-65]), Data (export/import) and Sync ([UI-23], [UI-77]). Only
// preferences: Help and the Trash have their own screens (ADR 033).
import { DEVICE_NAME_KEYS, KEEP_TITLE, OWNER_ID_NOTE, SYNC_SETTINGS_KEYS, type KeepWords, type SyncShown } from '@cinnabar/core';
import { WEEKDAY_NAMES } from '@cinnabar/filter';
import { nextTick, ref, watch } from 'vue';
import { useDraft } from '../logic/draft';
import { useKeyHint, useKeyText, withKey } from '../logic/key-hints';
import { bindKeys, useFieldKeys, useKeymap } from '../logic/keymap';
import { THEME_CHOICES, type ThemePreference } from '../logic/theme';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';
import SettingsBox from './SettingsBox.vue';
import Switch from './Switch.vue';
import SyncDot from './SyncDot.vue';
import TagSettings, { type SettingsTag } from './TagSettings.vue';
import ViewSettings from './ViewSettings.vue';
import type { SettingsSection, SettingsViewGroup } from '../logic/screens';

const SECTIONS: [SettingsSection, string][] = [['general', 'General'], ['views', 'Views'], ['properties', 'Properties'], ['tags', 'Tags'], ['data', 'Data'], ['sync', 'Sync']];

/** The two ways to import, each with a button that opens a file chooser. */
const IMPORTS: ['merge' | 'empty', string, string][] = [
  ['merge', 'Import and merge', 'Adds what’s missing and updates only rows that are newer in the file.'],
  ['empty', 'Import into an empty account', 'Only into an account without tasks. Restores everything as it was, ids and creation times included.'],
];
const fileInputs: Partial<Record<'merge' | 'empty', HTMLInputElement | null>> = {};

const props = defineProps<{
  section: SettingsSection;
  weekStart: number;
  theme: ThemePreference;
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
  /** [UI-40] In a browser: whether it keeps the data, as core words it (ADR 148); absent in the desktop app. */
  keep?: KeepWords | null | undefined;
}>();
const emit = defineEmits<{
  section: [section: SettingsSection];
  close: [];
  'week-start': [day: number];
  theme: [theme: ThemePreference];
  'device-name': [name: string];
  'device-name-reset': [];
  export: [];
  import: [file: File, mode: 'merge' | 'empty'];
  'view-edit': [id: string];
  'view-pin': [id: string, pinned: boolean];
  'restore-builtins': [];
  'view-select': [id: string];
  /** [UI-74] ↑ ↓ in the Views or Tags list. */
  'view-new': [];
  'tag-select': [tag: string];
  'tag-rename': [from: string, to: string, merge: boolean];
  'tag-show': [tag: string];
  /** [UI-77] *Copy* beside the owner id, or its key (`SYNC_SETTINGS_KEYS`). */
  'copy-owner-id': [];
  /** [UI-78] The switch *Sync on this device*: on resumes, off pauses. */
  'sync-on': [on: boolean];
}>();

function onImport(e: Event, mode: 'merge' | 'empty') {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) emit('import', file, mode);
  input.value = '';
}
const hint = useKeyHint(); // [UI-61]
const keyText = useKeyText();
/** [UI-61] [UI-77] *Copy*'s tooltip, with its key. */
const copyTitle = withKey('Copy owner id', keyText(SYNC_SETTINGS_KEYS.copyOwnerId.keys[0]));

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
  if (choice) emit('theme', choice.value);
}
</script>

<template>
  <div class="settings" role="region" aria-label="Settings">
    <header class="top">
      <!-- [UI-64] Always "Settings", with the tabs on their own line: they never move. -->
      <div class="title-row">
        <h1 class="title screen-title">Settings</h1>
        <button type="button" class="close bare-button" aria-label="Close settings" :title="hint('Close settings', 'keys:Escape')" @click="emit('close')"><Icon name="close" :size="18" /></button>
      </div>
      <nav class="tabs" aria-label="Settings sections">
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

    <div class="body">
      <slot v-if="section === 'properties'" name="properties" />

      <div v-else-if="section === 'general'" class="panel">
        <label class="row">
          <span>Week starts on</span>
          <select :value="weekStart" aria-label="Week starts on" @change="emit('week-start', Number(($event.target as HTMLSelectElement).value))">
            <option v-for="(d, i) in WEEKDAY_NAMES" :key="d" :value="i + 1">{{ d }}</option>
          </select>
        </label>
        <p class="note">Used by “this week”, “next week” and friends, on every device.</p>
        <label class="row">
          <span>Theme</span>
          <select :value="theme" aria-label="Theme" @change="onTheme">
            <option v-for="c in THEME_CHOICES" :key="c.value" :value="c.value">{{ c.label }}</option>
          </select>
        </label>
        <p class="note">Only on this device.</p>
        <label class="row">
          <span>This device’s name</span>
          <input
            ref="nameField" v-model="nameDraft.text.value" class="name" aria-label="This device’s name" spellcheck="false" autocomplete="off"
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

      <ViewSettings
        v-else-if="section === 'views'"
        :views="views ?? []" :selected-id="selectedViewId ?? null"
        @select="(id) => emit('view-select', id)" @new="emit('view-new')" @edit="(id) => emit('view-edit', id)"
        @pin="(id, on) => emit('view-pin', id, on)"
        @restore="emit('restore-builtins')"
      />

      <TagSettings
        v-else-if="section === 'tags'"
        :tags="tags ?? []" :selected="selectedTag ?? null" :views="tagViews ?? []" :error="tagError ?? null"
        @select="(t) => emit('tag-select', t)" @rename="(f, t, m) => emit('tag-rename', f, t, m)" @show="(t) => emit('tag-show', t)"
      />

      <div v-else-if="section === 'data'" class="panel">
        <div class="row">
          <span>Export</span>
          <button type="button" class="button" @click="emit('export')">Export all data as JSON</button>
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
      </div>

      <div v-else-if="section === 'sync'" class="panel">
        <template v-if="relay">
          <div class="row">
            <span>Sync on this device</span>
            <Switch :checked="!paused" label="Sync on this device" @change="(on) => emit('sync-on', on)" />
          </div>
          <div class="row">
            <span>Status</span>
            <span class="value"><SyncDot v-if="sync" :tone="sync.tone" />{{ sync?.words }}</span>
          </div>
          <p v-if="sync?.lastSynced || sync?.hint" class="note">{{ [sync.lastSynced, sync.hint].filter(Boolean).join(' ') }}</p>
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
              <template #action><CommandButton command="sync.addDevice" label="Add a device…" class="button">Add a device…</CommandButton></template>
            </SettingsBox>
            <SettingsBox title="Remove sync from this device">
              <p>Forgets the relay. This device keeps its data; to sync again, set up sync.</p>
              <template #action><CommandButton command="sync.remove" label="Remove sync from this device…" class="button">Remove sync…</CommandButton></template>
            </SettingsBox>
          </div>
        </template>
        <template v-else>
          <div class="row">
            <span>Sync is off</span>
            <CommandButton command="sync.setUp" label="Set up sync…" class="button">Set up sync…</CommandButton>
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
  display: flex;
  gap: 4px;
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
  max-width: 640px;
  padding: 16px 40px;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 48px;
  border-bottom: 1px solid var(--line);
  font-size: var(--text-body);
}

.row select,
.name,
.button {
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  color: var(--ink);
  font: inherit;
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
  width: 240px;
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
</style>
