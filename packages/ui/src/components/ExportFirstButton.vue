<script setup lang="ts">
// [UI-23] [UI-93] *Export first*, before an answer that replaces or removes this device's data: [EXP-01]'s export, the
// question left open. One button for both dialogs that offer it (R-254); each passes its own scope's key for it, which
// its keymap binds (`QUESTION_KEYS`, `SYNC_DIALOG_KEYS`: the command has none of its own).
import type { ScopedKey } from '@cinnabar/core';
import { computed } from 'vue';
import { useCommand, useKeyText, withKey } from '../logic/key-hints';

const props = defineProps<{ keys: ScopedKey }>();
const { run } = useCommand();
const keyText = useKeyText();
const shown = computed(() => keyText(props.keys)); // [UI-86] goes after a touch, back with a key
</script>

<template>
  <button
    type="button"
    class="button dialog-button"
    :title="withKey('Export first', shown)"
    @click="run('data.export', {})"
  >
    Export first <kbd v-if="shown">{{ shown }}</kbd>
  </button>
</template>
