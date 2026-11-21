<script setup lang="ts">
import TextSizePanel from '../components/TextSizePanel.vue';

// [UI-94] The text size panel (ADR 184): a modal, so each theme is its own variant; the root drawn at the size shown.
const setUp = (theme: string, size: number) => {
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.setProperty('--title-size', String(size));
};
</script>

<template>
  <Story title="TextSizePanel" group="settings">
    <Variant title="the default, 17px · light" :setup-app="() => setUp('light', 17)"
      ><TextSizePanel :size="17" :chosen="false"
    /></Variant>
    <Variant title="the largest, 24px · dark" :setup-app="() => setUp('dark', 24)"
      ><TextSizePanel :size="24" :chosen="true"
    /></Variant>
  </Story>
</template>
