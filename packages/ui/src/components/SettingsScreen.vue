<script setup lang="ts">
// Settings: General ([UI-22]), Views ([UI-58]), Properties ([PROP-03], [PROP-04]) and Data (export/import). Only
// preferences: Help and the Trash have their own screens (ADR 033).
import { computed } from 'vue';
import { useKeyHint } from '../logic/key-hints';
import Icon from './Icon.vue';

export type SettingsSection = 'general' | 'views' | 'properties' | 'data';
const SECTIONS: [SettingsSection, string][] = [['general', 'General'], ['views', 'Views'], ['properties', 'Properties'], ['data', 'Data']];

/** [UI-58] One view in the Views section. */
export interface SettingsView {
  id: string;
  name: string;
  /** The filter as the header's pill shows it. */
  summary: string;
  builtin: boolean;
  pinned: boolean;
}
/** [UI-58] Each sidebar group of your views, then the built-in ones. */
export interface SettingsViewGroup {
  name: string;
  /** The built-in views' group, which offers "Restore built-in views". */
  builtin?: boolean | undefined;
  views: SettingsView[];
}
/** The two ways to import, each with a button that opens a file chooser. */
const IMPORTS: ['merge' | 'empty', string, string][] = [
  ['merge', 'Import and merge', 'Adds what’s missing and updates only rows that are newer in the file.'],
  ['empty', 'Import into an empty account', 'Only into an account without tasks. Restores everything as it was, ids and creation times included.'],
];
const fileInputs: Partial<Record<'merge' | 'empty', HTMLInputElement | null>> = {};
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const props = defineProps<{
  section: SettingsSection;
  weekStart: number;
  theme: 'system' | 'light' | 'dark';
  views?: SettingsViewGroup[] | undefined;
}>();
/** [UI-58] "Yours" (each sidebar group under its own subheading), then "Built-in". */
const viewBlocks = computed(() => [
  { heading: 'Yours', builtin: false, groups: (props.views ?? []).filter((g) => !g.builtin) },
  { heading: 'Built-in', builtin: true, groups: (props.views ?? []).filter((g) => g.builtin) },
]);
const emit = defineEmits<{
  section: [section: SettingsSection];
  close: [];
  'week-start': [day: number];
  theme: [theme: 'system' | 'light' | 'dark'];
  export: [];
  import: [file: File, mode: 'merge' | 'empty'];
  'view-edit': [id: string];
  'view-pin': [id: string, pinned: boolean];
  'view-reset': [id: string];
  'view-delete': [id: string];
  'restore-builtins': [];
}>();

function onImport(e: Event, mode: 'merge' | 'empty') {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) emit('import', file, mode);
  input.value = '';
}
const hint = useKeyHint(); // [UI-61]
</script>

<template>
  <div class="settings" role="region" aria-label="Settings">
    <header class="top">
      <!-- [UI-64] Always "Settings", with the tabs on their own line: they never move. -->
      <div class="title-row">
        <h1 class="title">Settings</h1>
        <button type="button" class="close" aria-label="Close settings" :title="hint('Close settings', 'keys:Escape')" @click="emit('close')"><Icon name="close" :size="18" /></button>
      </div>
      <nav class="tabs" aria-label="Settings sections">
        <button
          v-for="[k, label] in SECTIONS"
          :key="k"
          type="button"
          class="tab"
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
            <option v-for="(d, i) in DAYS" :key="d" :value="i + 1">{{ d }}</option>
          </select>
        </label>
        <p class="note">Used by “this week”, “next week” and friends, on every device.</p>
        <label class="row">
          <span>Theme</span>
          <select :value="theme" aria-label="Theme" @change="emit('theme', ($event.target as HTMLSelectElement).value as 'system' | 'light' | 'dark')">
            <option value="system">Follow the system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <p class="note">Only on this device.</p>
      </div>

      <div v-else-if="section === 'views'" class="panel wide">
        <!-- Yours, by sidebar group, then the built-in views: the same order and headings as Properties ([PROP-19]). -->
        <section v-for="b in viewBlocks" :key="b.heading" class="vgroup" :aria-label="b.heading">
          <h2 class="vhead">{{ b.heading }}</h2>
          <p v-if="!b.builtin && !b.groups.length" class="note">
            Views you make appear here: “New view” in the sidebar, or “Pin as view” on a task.
          </p>
          <section v-for="g in b.groups" :key="g.name" class="vsubgroup" :aria-label="g.name">
          <h3 v-if="!b.builtin" class="vsub">{{ g.name }}</h3>
          <div v-for="v in g.views" :key="v.id" class="vrow" :aria-label="v.name">
            <div class="vtext">
              <div class="vname">{{ v.name }}</div>
              <div class="vfilter" :title="v.summary">{{ v.summary }}</div>
            </div>
            <label class="pin">
              <span>In sidebar</span>
              <input type="checkbox" role="switch" class="switch" :checked="v.pinned" :aria-label="`${v.name} in sidebar`" @change="emit('view-pin', v.id, ($event.target as HTMLInputElement).checked)" />
            </label>
            <button type="button" class="button" :aria-label="`Edit ${v.name}`" @click="emit('view-edit', v.id)">Edit</button>
            <button v-if="v.builtin" type="button" class="button" :aria-label="`Reset ${v.name}`" @click="emit('view-reset', v.id)">Reset</button>
            <button type="button" class="button danger" :aria-label="`Delete ${v.name}`" @click="emit('view-delete', v.id)">Delete</button>
          </div>
          </section>
          <!-- [VIEW-02] Built-in views can be deleted; this brings them back. -->
          <button v-if="b.builtin" type="button" class="button restore" @click="emit('restore-builtins')">Restore built-in views</button>
        </section>
      </div>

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
  font-family: var(--font-display);
  font-size: 38px;
  font-weight: 500;
}

.tabs {
  display: flex;
  gap: 4px;
  margin-left: -14px; /* the first tab's label lines up with the title */
}

.tab {
  height: 32px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.tab.on {
  background: var(--nav-sel);
  color: var(--ink);
  font-weight: 600;
}

.close {
  display: flex;
  padding: 6px;
  border: 0;
  background: none;
  color: var(--mute);
  cursor: pointer;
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
  font-size: 15px;
}

.row select,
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

.note {
  margin: 6px 0 18px;
  font-size: 13px;
  color: var(--mute);
}

.panel.wide {
  max-width: 820px;
  overflow-y: auto;
  box-sizing: border-box;
  max-height: 100%;
}

.vgroup + .vgroup {
  margin-top: 28px;
}

.vsub {
  margin: 14px 0 2px;
  font-size: 13px;
  font-weight: 600;
  color: var(--mute);
}

.vhead {
  margin: 0 0 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.vrow {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  border-bottom: 1px solid var(--line);
}

.vtext {
  flex: 1;
  min-width: 0;
}

.restore {
  margin-top: 14px;
}

.vname {
  font-size: 15px;
}

.vfilter {
  margin-top: 2px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 13px;
  color: var(--mute);
}

.pin {
  font-size: 13px;
  color: var(--mute);
}

.pin {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.button.danger {
  color: var(--red);
}

.switch {
  appearance: none;
  position: relative;
  width: 40px;
  height: 22px;
  margin: 0;
  border-radius: 11px;
  background: var(--line);
  cursor: pointer;
}

.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--bg);
  transition: left 0.12s;
}

.switch:checked {
  background: var(--acc);
}

.switch:checked::after {
  left: 21px;
}
</style>
