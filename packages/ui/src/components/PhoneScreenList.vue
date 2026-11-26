<script setup lang="ts" generic="K extends string">
// [UI-87] A phone screen that lists the screens it opens (Settings' sections, Help's pages): a row each, its name and a
// chevron; a tap opens it.
import { ref } from 'vue';

defineProps<{
  /** What the list is, for a screen reader: "Settings sections", "Help pages". */
  label: string;
  rows: readonly (readonly [K, string])[];
}>();
const emit = defineEmits<{ open: [key: K] }>();

const root = ref<HTMLElement>();
/** [UI-87] Going back to the list, the row of the screen it showed takes the focus. */
defineExpose({
  focus: (key: K) => root.value?.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus(),
});
</script>

<template>
  <nav ref="root" class="screen-list" :aria-label="label">
    <button
      v-for="[k, name] in rows"
      :key="k"
      type="button"
      class="screen-row list-item"
      :data-key="k"
      @click="emit('open', k)"
    >
      {{ name }}
    </button>
  </nav>
</template>

<style scoped>
.screen-list {
  display: flex;
  flex-direction: column;
  padding: 8px;
  overflow-y: auto;
}

.screen-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-body);
  text-align: left;
  cursor: pointer;
}

/* The chevron drawn, not written, with no words for a screen reader: the row's text and name are the screen's alone. */
.screen-row::after {
  content: '›' / '';
  color: var(--mute);
}
</style>
