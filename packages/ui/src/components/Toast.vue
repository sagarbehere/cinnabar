<script setup lang="ts">
// Feedback after an action, with Undo ([DROP-09], [TREE-14], [UI-72]). ⌘Z also undoes. The status
// region is always present, so its text is announced; how long a toast stays is `logic/toast.ts`.
import { useKeyHint } from '../logic/key-hints';
import type { ToastHold } from '../logic/toast';

defineProps<{ message?: string | undefined; actionLabel?: string | undefined }>();
defineEmits<{ action: []; hold: [kind: ToastHold, on: boolean] }>();
const hint = useKeyHint(); // [UI-61]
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
      <button v-if="actionLabel" type="button" class="action" :title="actionLabel === 'Undo' ? hint('Undo', 'edit.undo') : undefined" @click="$emit('action')">{{ actionLabel }}</button>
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
  border-radius: 999px;
  background: var(--ink);
  color: var(--bg);
  font-size: 14px;
  z-index: 50;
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
