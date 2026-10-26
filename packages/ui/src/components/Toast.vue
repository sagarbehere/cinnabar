<script setup lang="ts">
// Feedback after an action, with Undo ([DROP-09], [TREE-14], [UI-72]). Mod+Z also undoes. The status
// region is always present, so its text is announced; how long a toast stays is `logic/toast.ts`. Above it, in a
// region of its own, a slow job's words ([UI-92], ADR 177), which take no press. [UI-88] While the quick-add sheet is up the
// stack is drawn in it (`inSheet`): a modal sheet hides and blocks everything outside it, and covers the bottom it stands on.
import type { ToastHold } from '../logic/toast';
import CommandButton from './CommandButton.vue';

/** `undoVersion`: an Undo toast's history version; its Undo runs `edit.undo` for that version only (ADR 101). */
defineProps<{ message?: string | undefined; undoVersion?: number | undefined; busy?: string | undefined; inSheet?: boolean | undefined }>();
defineEmits<{ hold: [kind: ToastHold, on: boolean] }>();
</script>

<template>
  <div class="stack" :class="{ 'in-sheet': inSheet }">
    <div role="status" aria-live="polite" aria-label="Progress">
      <div v-if="busy" class="toast busy">{{ busy }}</div>
    </div>
    <div role="status" aria-live="polite" aria-label="Notifications">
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
  </div>
</template>

<style scoped>
.stack {
  position: fixed;
  left: 50%;
  bottom: calc(var(--toast-gap) + var(--screen-bottom)); /* [UI-88] above the home indicator, or the on-screen keyboard while it is up; on the phone above the + */
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  z-index: var(--layer-toast);
}

/* [UI-88] in the sheet, above its title: in its flow, so it covers nothing of it */
.stack.in-sheet {
  position: static;
  transform: none;
}

.stack.in-sheet:has(.toast) {
  margin-bottom: 14px;
}

.toast {
  display: flex;
  align-items: center;
  gap: 16px;
  max-width: 640px;
  padding: 12px 20px;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--bg);
  font-size: var(--text-ui);
  pointer-events: auto;
}

.busy {
  pointer-events: none;
}

.action {
  /* [UI-32] a finger's press on the phone (`--press-min`), reaching over the toast's padding so the toast keeps its height */
  min-width: var(--press-min);
  min-height: var(--press-min);
  margin-block: calc(-1 * max(0px, (var(--press-min) - 1lh) / 2));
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
