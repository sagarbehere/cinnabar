<script setup lang="ts">
// [UI-74] The list of a Settings list and panel (Views, Tags, Properties). ↑ ↓ and J K reach it from
// anywhere on its tab as the app's `selection.up`/`selection.down` ([CMD-51], ADR 102); while the list
// has the focus, the focus follows the selected item (the one marked `aria-current`). It also draws
// the three lists alike (R-26): the column, its headings (`.section`), items (`.item`, `.active`) and
// the empty note (`.empty`), given by each screen in the slot.
import { nextTick, ref, watch } from 'vue';

const props = defineProps<{ label: string; selected: string | null }>();

const nav = ref<HTMLElement>();
watch(() => props.selected, async () => {
  if (!nav.value?.contains(document.activeElement)) return; // a change from elsewhere doesn't take focus
  await nextTick();
  nav.value?.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
});
</script>

<template>
  <nav ref="nav" class="settings-list" :aria-label="label"><slot /></nav>
</template>

<style scoped>
.settings-list {
  width: 262px;
  flex-shrink: 0;
  box-sizing: border-box;
  padding: 8px 16px 24px;
  border-right: 1px solid var(--line);
  overflow-y: auto;
}

:slotted(.section) {
  padding: 18px 12px 8px;
  font-size: var(--text-label);
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

:slotted(.item) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-list);
  cursor: pointer;
}

:slotted(.item.active) {
  background: var(--nav-sel);
  font-weight: 600;
}

:slotted(.empty) {
  margin: 0;
  padding: 0 12px;
  font-size: var(--text-note);
  color: var(--mute);
}
</style>
