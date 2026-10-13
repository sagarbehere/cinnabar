<script setup lang="ts">
// [UI-74] The list of a Settings list and panel (Views, Tags, Properties). ↑ ↓ and J K reach it from
// anywhere on its tab as the app's `selection.up`/`selection.down` ([CMD-51], ADR 102); while the list
// has the focus, the focus follows the selected item (the one marked `aria-current`).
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
  <nav ref="nav" :aria-label="label"><slot /></nav>
</template>
