<script setup lang="ts">
// [UI-73] The window's only content when there is no database to use (ADR 052): what happened, why, and, after an
// erase that ended in this window ([CMD-53], core's `FATAL_RELOADS`), *Reload*, which has the focus. It replaces the
// app, its commands included.
import { onMounted, ref } from 'vue';

defineProps<{ text: string; reason?: string | undefined; reload?: boolean }>();
const emit = defineEmits<{ reload: [] }>();
const button = ref<HTMLButtonElement>();
onMounted(() => button.value?.focus());
</script>

<template>
  <div class="fatal" role="alert">
    <p>{{ text }}</p>
    <p v-if="reason" class="reason">{{ reason }}</p>
    <button v-if="reload" ref="button" type="button" class="button" @click="emit('reload')">Reload</button>
  </div>
</template>

<style scoped>
.fatal {
  padding: 32px;
  color: var(--red);
}

.reason {
  color: var(--mute);
}
</style>
