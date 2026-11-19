<script setup lang="ts">
// [UI-73] The window's only content when there is no database to use (ADR 052): what happened, why, and, after an
// erase that ended in this window ([CMD-53], core's `FATAL_RELOADS`), *Reload*, which has the focus. It replaces the
// app, its commands included. Drawn in the window messages' one frame (`WindowMessage`, R-496).
import WindowMessage from './WindowMessage.vue';

defineProps<{ text: string; reason?: string | undefined; reload?: boolean }>();
const emit = defineEmits<{ reload: [] }>();
</script>

<template>
  <WindowMessage :text="text" :reason="reason" danger>
    <!-- the slot only with an answer: an empty one would still draw the answers' row (review F1 of 549b791) -->
    <template v-if="reload" #default>
      <button type="button" class="button" @click="emit('reload')">Reload</button>
    </template>
  </WindowMessage>
</template>
