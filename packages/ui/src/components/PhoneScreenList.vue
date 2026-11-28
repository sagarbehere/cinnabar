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
  padding: var(--space-2) 0;
  overflow-y: auto;
}

/* [UI-83] [UI-118] A plain list, as iOS draws one: the row's words on the screen's edge, its separator inset to them,
   a pressed row filled the screen's whole width. */
.screen-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: var(--list-row-h);
  padding: 0 var(--margin-screen);
  border: 0;
  border-radius: 0;
  background: linear-gradient(var(--line), var(--line)) no-repeat left var(--margin-screen) bottom / 100% 1px;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-body);
  text-align: left;
  cursor: pointer;
}

.screen-row:active {
  background-color: var(--nav-sel);
}

/* The chevron drawn, not written, with no words for a screen reader: the row's text and name are the screen's alone. */
.screen-row::after {
  content: '›' / '';
  color: var(--mute);
}
</style>
