<script setup lang="ts">
import FloatingAdd from '../components/FloatingAdd.vue';
import SelectionBar from '../components/SelectionBar.vue';
import ThemePair from './ThemePair.vue';

// [UI-85] D80: the selection mode's bar at 390px, with two selected and with none (its items not pressable); [UI-25] the
// floating + it stands in place of.
const items = [
  { id: 'task.toggleComplete' as const, label: 'Complete' },
  { id: 'task.moveTo' as const, label: 'Move to…' },
  { id: 'task.delete' as const, label: 'Delete' },
  { id: 'detail.open' as const, label: 'More' },
];
const phone = () => document.documentElement.setAttribute('data-arrangement', 'phone');
</script>

<template>
  <Story title="SelectionBar" group="list">
    <Variant title="two selected, and none, 390px wide" :setup-app="phone">
      <ThemePair width="390px">
        <div class="frame"><SelectionBar text="2 tasks selected" :items="items" :none="false" /></div>
        <div class="frame"><SelectionBar text="0 tasks selected" :items="items" :none="true" /></div>
        <div class="frame"><FloatingAdd /></div>
      </ThemePair>
    </Variant>
  </Story>
</template>

<style scoped>
/* the bar is fixed to the window's bottom: each sits in a frame of its own here (a transform makes it the bar's box) */
.frame {
  position: relative;
  height: var(--fab-room);
  transform: translateZ(0);
}
</style>
