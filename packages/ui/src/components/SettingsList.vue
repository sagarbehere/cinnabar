<script setup lang="ts">
// [UI-74] The list of a Settings list and panel (Views, Tags, Properties): while it has focus, ↑ ↓
// ask to move the selection (`move`, which the app runs as `selection.up`/`selection.down`), and
// focus follows the selected item (the one marked `aria-current`), so the keys keep working.
// Its own @keydown is the interim the owner chose until R-25's keyboard scopes (ADR 068, "Clarified
// when built"): one handler for the three lists, where there were copies.
import { nextTick, ref, watch } from 'vue';

const props = defineProps<{ label: string; selected: string | null }>();
const emit = defineEmits<{ move: [delta: number] }>();

const nav = ref<HTMLElement>();
function onKey(e: KeyboardEvent) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  e.stopPropagation(); // the app's keys never see it
  emit('move', e.key === 'ArrowDown' ? 1 : -1);
}
watch(() => props.selected, async () => {
  if (!nav.value?.contains(document.activeElement)) return; // a change from elsewhere doesn't take focus
  await nextTick();
  nav.value?.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
});
</script>

<template>
  <nav ref="nav" :aria-label="label" @keydown="onKey"><slot /></nav>
</template>
