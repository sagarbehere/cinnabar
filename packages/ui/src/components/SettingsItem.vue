<script setup lang="ts">
// [UI-74] One item of a Settings list (ADR 132): a button marked `aria-current` while it is the selected
// one, which SettingsList's keys and focus follow, so no caller can leave the mark out; or, `locked`, a
// row that can't be selected (Settings → Properties' built-in fields). SettingsList draws them.
defineProps<{ active?: boolean | undefined; locked?: boolean | undefined }>();
</script>

<template>
  <div v-if="locked" class="item locked"><slot /></div>
  <button v-else type="button" class="item" :class="{ active }" :aria-current="active ? 'true' : undefined"><slot /></button>
</template>
