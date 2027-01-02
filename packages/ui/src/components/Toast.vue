<script setup lang="ts">
// Feedback after an action, with Undo ([DROP-09], [TREE-14], [UI-72]). Mod+Z also undoes. The status
// region is always present, so its text is announced; how long a toast stays is `logic/toast.ts`. Above it, in a
// region of its own, a slow job's words ([UI-92], ADR 177), which take no press. [UI-88] D76: while a modal that stays
// open hosts them (`toast-host.ts`), the stack is drawn in it, moved there and back rather than drawn twice.
import { computed, watch } from 'vue';
import type { ToastHold } from '../logic/toast';
import { useToastPlace } from '../logic/toast-host';
import CommandButton from './CommandButton.vue';
import WorkingRing from './WorkingRing.vue';

/** `undoVersion`: an Undo toast's history version; its Undo runs `edit.undo` for that version only (ADR 101). */
defineProps<{ message?: string | undefined; undoVersion?: number | undefined; busy?: string | undefined }>();
const emit = defineEmits<{ hold: [kind: ToastHold, on: boolean] }>();
const placed = useToastPlace();
/** The modal hosting the stack, if one does (a computed: a top-level ref would be unwrapped in the template). */
const host = computed(() => placed?.value ?? null);
// a move may take the toast from under the pointer or the focus with no leave event (review F3 of bc3b71d)
watch(host, () => {
  emit('hold', 'pointer', false);
  emit('hold', 'focus', false);
});
</script>

<template>
  <Teleport :to="host ?? 'body'" :disabled="!host">
    <div class="stack" :class="{ 'in-sheet': !!host }">
      <div role="status" aria-live="polite" aria-label="Progress">
        <div v-if="busy" class="toast busy"><WorkingRing class="ring" />{{ busy }}</div>
      </div>
      <div role="status" aria-live="polite" aria-label="Notifications">
        <div
          v-if="message"
          class="toast"
          @pointerenter="emit('hold', 'pointer', true)"
          @pointerleave="emit('hold', 'pointer', false)"
          @focusin="emit('hold', 'focus', true)"
          @focusout="emit('hold', 'focus', false)"
        >
          <span class="words">{{ message }}</span>
          <!-- a press leaves the focus where it was: in a hosting modal, its field, so the keyboard stays up and Esc still closes it -->
          <CommandButton
            v-if="undoVersion !== undefined"
            v-slot="{ label }"
            command="edit.undo"
            :args="{ version: undoVersion }"
            class="action"
            @mousedown.prevent
            >{{ label }}</CommandButton
          >
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.stack {
  position: fixed;

  /* centred by both insets, not left 50% and a shift back: that left the toast half the screen to wrap in (B-97) */
  inset-inline: var(--toast-side);
  /* [UI-88] above the home indicator, or the on-screen keyboard while it is up; on the phone above the + */
  bottom: calc(var(--toast-gap) + var(--screen-bottom));
  width: fit-content;
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  pointer-events: none;
  z-index: var(--layer-toast);
}

/* [UI-88] in a modal that hosts it, above its contents: in its flow, so it covers nothing of it */
.stack.in-sheet {
  position: static;
}

.stack.in-sheet:has(.toast) {
  margin-bottom: var(--space-4);
}

.toast {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  max-width: var(--toast-max-w);
  padding: var(--space-3) var(--space-5);
  border-radius: var(--radius-toast);
  background: var(--toast);
  color: var(--toast-ink);
  font-size: var(--text-ui);
  pointer-events: auto;
}

.busy {
  gap: var(--space-3);
  pointer-events: none;
}

/* [UI-72] about a line, as core words it (`shortText`); an explanation the lines it needs (an import's refusal takes five on a phone), eight at most, whatever it holds */
.words {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 8;
  line-clamp: 8;
  min-width: 0;
  overflow: hidden;
  overflow-wrap: anywhere;
}

/* [UI-92] the ring in the toast's own ink */
.ring {
  --ring-track: var(--toast-ring);
  --ring-head: var(--toast-ink);
}

.action {
  flex-shrink: 0; /* beside the longest message, Undo whole */

  /* [UI-32] a finger's press under one (`--press-min`), reaching over the toast's padding so the toast keeps its height */
  min-width: var(--press-min);
  min-height: var(--press-min);
  margin-block: calc(-1 * max(0px, (var(--press-min) - 1lh) / 2));
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: var(--weight-strong);
  text-decoration: underline;
  cursor: pointer;
}
</style>
