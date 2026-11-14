<script setup lang="ts">
// [UI-74] One item of a Settings list (ADR 132): a button marked `aria-current` while it is the selected
// one, which SettingsList's keys and focus follow, so no caller can leave the mark out. SettingsList draws them.
defineProps<{ active?: boolean | undefined }>();
</script>

<template>
  <button type="button" class="item" :class="{ active }" :aria-current="active ? 'true' : undefined"><slot /></button>
</template>
