<script setup lang="ts">
// R-496: the window's only content, shown before or instead of the app ([UI-73]'s fatal message, [UI-111]'s cleared
// storage): what happened, why if known, and the answers it offers, the first with the focus so Enter takes it and Tab
// reaches the next. One frame; each message brings its own words and buttons (the slot).
import { onMounted, ref } from 'vue';

defineProps<{ text: string; reason?: string | undefined; danger?: boolean }>();
const answers = ref<HTMLElement>();
onMounted(() => answers.value?.querySelector('button')?.focus());
</script>

<template>
  <div class="window-message" :class="{ danger }" role="alert">
    <p>{{ text }}</p>
    <p v-if="reason" class="reason">{{ reason }}</p>
    <div v-if="$slots.default" ref="answers" class="answers"><slot /></div>
  </div>
</template>

<style scoped>
.window-message {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 32px;
}

.danger {
  color: var(--red);
}

.reason {
  color: var(--mute);
}

.answers {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
