<script setup lang="ts">
// [CMD-43] [UI-97] The one completion list (ADR 198 decision 5): a listbox under a text box, teleported to <body>, its
// items' ids `completionItemId` for the box's aria-activedescendant. Its box places it and keeps the highlighted item
// (`useCompletionList`) and takes the keys; this draws it, and says when the pointer moves over an item or picks one.
import { ref } from 'vue';
import { completionItemId, type CompletionRow, type ListPosition } from '../logic/completion-list';

defineProps<{
  /** The list's id; each item's is `completionItemId(id, i)`. */
  id: string;
  label: string;
  items: readonly CompletionRow[];
  /** The highlighted item, or -1 for none. */
  active: number;
  position: ListPosition;
}>();
const emit = defineEmits<{ hover: [index: number]; choose: [item: CompletionRow] }>();

const el = ref<HTMLElement | null>(null);
defineExpose({ el });
</script>

<template>
  <Teleport to="body">
    <div
      :id="id"
      ref="el"
      class="qe-list popover"
      role="listbox"
      :aria-label="label"
      :style="{
        left: `${position.left}px`,
        top: `${position.top}px`,
        ...(position.maxHeight === null ? {} : { maxHeight: `${position.maxHeight}px` }),
      }"
      @mousedown.prevent
    >
      <template v-for="(item, i) in items" :key="item.id">
        <div v-if="item.group" class="qe-group section-label" role="presentation">{{ item.group }}</div>
        <div
          :id="completionItemId(id, i)"
          class="qe-item list-item"
          :class="{ on: i === active }"
          role="option"
          :aria-selected="i === active"
          @mousemove="emit('hover', i)"
          @click="emit('choose', item)"
        >
          {{ item.label }}<span v-if="item.hint" class="list-hint">{{ item.hint }}</span>
        </div>
      </template>
    </div>
  </Teleport>
</template>

<style>
/* [CMD-43] The completion list. Not scoped: it is teleported to <body>. */
.qe-list.popover {
  /* both classes: it outranks `.popover`'s layer by its selector, not by load order */
  position: fixed;
  z-index: var(--layer-dialog-popover); /* [UI-25] over the quick-add sheet, its field's own (review F1 of 6f2a6ff) */
  pointer-events: auto; /* a modal dialog sets none on the body, where the list is */
  width: max-content; /* its own width, wherever it sits: measured where it was, then placed by it (`keptInside`) */
  min-width: var(--completion-min-width);
  max-height: var(--completion-max-height); /* until placed, when the room left may cap it */
  max-width: var(--completion-max-width);
  overflow-y: auto;
  font-size: var(--text-ui);
}

.qe-item {
  display: flex;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-1) var(--space-2);
  cursor: default;
}

.qe-group {
  padding: var(--space-2) var(--space-2) var(--space-1);
}
</style>
