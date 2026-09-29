<script setup lang="ts">
// Settings: General ([UI-22]), Views ([UI-58]), Properties ([PROP-03], [PROP-04]), Data (export/import) and Help ([UI-60]).
import { useKeyHint } from '../logic/key-hints';
import Icon from './Icon.vue';

export type SettingsSection = 'general' | 'views' | 'properties' | 'data' | 'help';
export type HelpPageKey = 'syntax' | 'keys';
const SECTIONS: [SettingsSection, string][] = [['general', 'General'], ['views', 'Views'], ['properties', 'Properties'], ['data', 'Data'], ['help', 'Help']];
const HELP_PAGES: [HelpPageKey, string][] = [['syntax', 'Filter syntax'], ['keys', 'Keyboard shortcuts']];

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
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

defineProps<{
  section: SettingsSection;
  weekStart: number;
  theme: 'system' | 'light' | 'dark';
  /** [UI-60] Which Help page is shown. */
  helpPage?: HelpPageKey | undefined;
  views?: SettingsViewGroup[] | undefined;
}>();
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
  'help-page': [page: HelpPageKey];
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
      <div>
        <div class="eyebrow">Settings</div>
        <h1 class="title">{{ SECTIONS.find(([k]) => k === section)?.[1] }}</h1>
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
      <button type="button" class="close" aria-label="Close settings" :title="hint('Close settings', 'keys:Escape')" @click="emit('close')"><Icon name="close" :size="18" /></button>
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
        <p v-if="(views ?? []).every((g) => g.views.every((v) => v.builtin))" class="note">
          Views you make appear here: “New view” in the sidebar, or “Pin as view” on a task.
        </p>
        <section v-for="g in views ?? []" :key="g.name" class="vgroup" :aria-label="g.name">
          <h2 class="vhead">{{ g.name }}</h2>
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
          <!-- [VIEW-02] Built-in views can be deleted; this brings them back. -->
          <button v-if="g.builtin" type="button" class="button restore" @click="emit('restore-builtins')">Restore built-in views</button>
        </section>
      </div>

      <div v-else-if="section === 'data'" class="panel">
        <div class="row">
          <span>Export</span>
          <button type="button" class="button" @click="emit('export')">Export all data as JSON</button>
        </div>
        <p class="note">Everything, including deleted tasks. Works offline. Keep it as a backup.</p>
        <label class="row">
          <span>Import and merge</span>
          <input type="file" accept="application/json,.json" aria-label="Import and merge" @change="onImport($event, 'merge')" />
        </label>
        <p class="note">Adds what’s missing and updates only rows that are newer in the file.</p>
        <label class="row">
          <span>Import into an empty account</span>
          <input type="file" accept="application/json,.json" aria-label="Import into an empty account" @change="onImport($event, 'empty')" />
        </label>
      </div>

      <div v-else class="help-section">
        <nav class="subnav" aria-label="Help pages">
          <button
            v-for="[k, label] in HELP_PAGES" :key="k" type="button" class="subtab" :class="{ on: k === (helpPage ?? 'syntax') }"
            :aria-current="k === (helpPage ?? 'syntax') ? 'page' : undefined" @click="emit('help-page', k)"
          >
            {{ label }}
          </button>
        </nav>
        <div class="help-body"><slot name="help" /></div>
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
  align-items: flex-end;
  gap: 24px;
  padding: 40px 40px 16px;
  border-bottom: 1px solid var(--line);
}

.eyebrow {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.title {
  margin: 4px 0 0;
  font-family: var(--font-display);
  font-size: 38px;
  font-weight: 500;
}

.tabs {
  flex: 1;
  display: flex;
  gap: 4px;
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

.help-section {
  display: flex;
  gap: 40px;
  height: 100%;
  box-sizing: border-box;
  padding: 0 40px;
}

.subnav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 180px;
  padding-top: 16px;
}

.subtab {
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}

.subtab.on {
  background: var(--nav-sel);
  color: var(--ink);
  font-weight: 600;
}

.help-body {
  flex: 1;
  max-width: 640px;
  overflow-y: auto;
  padding-bottom: 32px;
}
</style>
