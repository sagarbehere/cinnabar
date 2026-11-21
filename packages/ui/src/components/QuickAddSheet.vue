<script setup lang="ts">
// [UI-25] Creating on the phone: the entry row ([CMD-27]) as a sheet over the screen, from the bottom, above the
// keyboard (`.modal-dialog`, [UI-88]). TaskList owns the entry and its text and puts its field in the slot; the sheet
// adds *Add* (Enter's: creates the task and ends) and *Add another* (the key that adds another's: creates it, empty again, D75).
// It hosts the toasts while it is up ([UI-88], D76).
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { ref } from 'vue';
import { useToastHost } from '../logic/toast-host';

defineProps<{
  /** "New task" or "New subtask", as the entry row's placeholder says. */
  title: string;
  /** Whether the text has a title to create: without one neither button creates ([CMD-36]). */
  canAdd: boolean;
}>();
const emit = defineEmits<{ add: [another: boolean] }>();

const content = ref<{ $el: HTMLElement }>();
defineExpose({ el: () => content.value?.$el });
const toasts = ref<HTMLElement>();
useToastHost(() => toasts.value);
</script>

<template>
  <DialogRoot :open="true">
    <DialogPortal>
      <DialogOverlay class="modal-overlay" />
      <!-- Esc and a press outside are the entry's own (TaskList), as for the entry row -->
      <DialogContent
        ref="content"
        class="quick-add modal-dialog"
        @escape-key-down.prevent
        @interact-outside.prevent
        @open-auto-focus.prevent
        @close-auto-focus.prevent
      >
        <div ref="toasts" />
        <DialogTitle class="modal-title">{{ title }}</DialogTitle>
        <DialogDescription class="visually-hidden"
          >Type the task, with dates, tags and properties as on the desktop.</DialogDescription
        >
        <slot />
        <div class="modal-actions">
          <button
            type="button"
            class="button dialog-button modal-actions-left"
            :disabled="!canAdd"
            @click="emit('add', true)"
          >
            Add another
          </button>
          <button
            type="button"
            class="button dialog-button button-primary"
            :disabled="!canAdd"
            @click="emit('add', false)"
          >
            Add
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
