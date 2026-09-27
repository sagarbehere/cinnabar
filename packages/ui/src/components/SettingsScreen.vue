<script setup lang="ts">
// Settings: General ([UI-22]), Properties ([PROP-03], [PROP-04]), Data (export/import) and Shortcuts.
import Icon from './Icon.vue';

export type SettingsSection = 'general' | 'properties' | 'data' | 'shortcuts';
const SECTIONS: [SettingsSection, string][] = [['general', 'General'], ['properties', 'Properties'], ['data', 'Data'], ['shortcuts', 'Shortcuts']];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

defineProps<{
  section: SettingsSection;
  weekStart: number;
  theme: 'system' | 'light' | 'dark';
  shortcuts: { title: string; keys: string }[];
}>();
const emit = defineEmits<{
  section: [section: SettingsSection];
  close: [];
  'week-start': [day: number];
  theme: [theme: 'system' | 'light' | 'dark'];
  export: [];
  import: [file: File, mode: 'merge' | 'empty'];
}>();

function onImport(e: Event, mode: 'merge' | 'empty') {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) emit('import', file, mode);
  input.value = '';
}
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
      <button type="button" class="close" aria-label="Close settings" @click="emit('close')"><Icon name="close" :size="18" /></button>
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

      <div v-else class="panel">
        <div v-for="s in shortcuts" :key="s.title" class="row shortcut"><span>{{ s.title }}</span><kbd>{{ s.keys }}</kbd></div>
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

kbd {
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--mute);
}
</style>
