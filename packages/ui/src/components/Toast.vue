<script setup lang="ts">
// Feedback after an action, with Undo ([DROP-09], [TREE-14], [UI-72]). Mod+Z also undoes. The status
// region is always present, so its text is announced; how long a toast stays is `logic/toast.ts`.
import type { ToastHold } from '../logic/toast';
import CommandButton from './CommandButton.vue';

/** `undoVersion`: an Undo toast's history version; its Undo runs `edit.undo` for that version only (ADR 101). */
defineProps<{ message?: string | undefined; undoVersion?: number | undefined }>();
defineEmits<{ hold: [kind: ToastHold, on: boolean] }>();
</script>

<template>
  <div role="status" aria-live="polite">
    <div
      v-if="message"
      class="toast"
      @pointerenter="$emit('hold', 'pointer', true)"
      @pointerleave="$emit('hold', 'pointer', false)"
      @focusin="$emit('hold', 'focus', true)"
      @focusout="$emit('hold', 'focus', false)"
    >
      <span>{{ message }}</span>
      <CommandButton v-if="undoVersion !== undefined" v-slot="{ label }" command="edit.undo" :args="{ version: undoVersion }" class="action">{{ label }}</CommandButton>
    </div>
  </div>
</template>

<style scoped>
.toast {
  position: fixed;
  left: 50%;
  bottom: 32px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 16px;
  max-width: 640px;
  padding: 12px 20px;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--bg);
  font-size: var(--text-ui);
  z-index: var(--layer-toast);
}

.action {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}
</style>
