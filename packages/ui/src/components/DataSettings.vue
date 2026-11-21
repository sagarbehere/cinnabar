<script setup lang="ts">
// Settings → Data: export, the two ways to import, whether the browser keeps the data ([UI-40]), and erasing this
// device's data ([UI-93]).
import { ERASE_BOX, KEEP_TITLE, type KeepWords } from '@cinnabar/core';
import { useCommand } from '../logic/key-hints';
import CommandButton from './CommandButton.vue';
import SettingsBox from './SettingsBox.vue';

defineProps<{
  /** [UI-40] In a browser: whether it keeps the data, as core words it (ADR 148); absent in a native app. */
  keep?: KeepWords | null | undefined;
}>();

/** The two ways to import, each with a button that opens a file chooser. */
const IMPORTS: ['merge' | 'empty', string, string][] = [
  ['merge', 'Import and merge', 'Adds what’s missing and updates only rows that are newer in the file.'],
  [
    'empty',
    'Import into an empty account',
    'Only into an account without tasks. Restores everything as it was, ids and creation times included.',
  ],
];
const fileInputs: Partial<Record<'merge' | 'empty', HTMLInputElement | null>> = {};

// ADR 164: the file choosers run their command with what was chosen.
const { run } = useCommand();
async function onImport(e: Event, mode: 'merge' | 'empty') {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) run('data.import', { args: { text: await file.text(), mode } }); // [EXP-08] core reads it
}
</script>

<template>
  <div class="panel">
    <div class="row">
      <span>Export</span>
      <CommandButton command="data.export" label="Export all data as JSON" class="button"
        >Export all data as JSON</CommandButton
      >
    </div>
    <p class="note">Everything, including what’s in the Trash. Works offline. Keep it as a backup.</p>
    <!-- The browser's own file inputs don't look or act like buttons: a real button opens the hidden input. -->
    <div v-for="[mode, label, note] in IMPORTS" :key="mode">
      <div class="row">
        <span>{{ label }}</span>
        <button type="button" class="button" :aria-label="`${label}: choose a file`" @click="fileInputs[mode]?.click()">
          Choose file…
        </button>
        <input
          :ref="(el) => (fileInputs[mode] = el as HTMLInputElement | null)"
          type="file"
          accept="application/json,.json"
          class="file"
          :aria-label="label"
          tabindex="-1"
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
          <CommandButton v-if="keep.button" command="data.protect" :label="keep.button" class="button">{{
            keep.button
          }}</CommandButton>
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
</template>

<style scoped src="./settings-rows.css"></style>
<style scoped>
.file {
  display: none;
}

.keep-ok {
  color: var(--ok);
}

.keep-mute {
  color: var(--mute);
}
</style>
