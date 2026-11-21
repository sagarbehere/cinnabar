<script setup lang="ts">
import { onMounted, ref } from 'vue';
import ContextMenu from '../components/ContextMenu.vue';
import type { MenuItem } from '../logic/menu';
import { storyItem } from './menu-items';

// [UI-50] R-26: the menu open, as a right-click opens it. It takes the focus, so each theme is its own variant.
const items: MenuItem[] = [
  storyItem('task.newSubtask'),
  storyItem('task.moveTo'),
  storyItem('task.pinAsView'),
  storyItem('task.delete', { separator: true }),
];
const target = ref<HTMLElement>();
onMounted(() => {
  const box = target.value?.getBoundingClientRect();
  if (box)
    target.value?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, clientX: box.left + 24, clientY: box.top + 24 }),
    );
});
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="ContextMenu" group="pickers">
    <Variant title="open · light" :setup-app="() => setTheme('light')">
      <ContextMenu label="Task actions" :items="items"
        ><div ref="target" style="height: 260px">Right-click here</div></ContextMenu
      >
    </Variant>
    <Variant title="open · dark" :setup-app="() => setTheme('dark')">
      <ContextMenu label="Task actions" :items="items"
        ><div ref="target" style="height: 260px">Right-click here</div></ContextMenu
      >
    </Variant>
  </Story>
</template>
