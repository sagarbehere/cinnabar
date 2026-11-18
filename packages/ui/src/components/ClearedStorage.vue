<script setup lang="ts">
// [UI-111] ADR 211: a native app's web-view storage cleared, its phrase still in the keychain and the shell's mark beside
// it. The window's only content, shown before anything opens: what happened (core's `clearedStorageText`), then
// *Open my account again* when the mark holds a relay to sync it back from, and *Start a new account*. The first has the
// focus, so Enter answers with it; Tab reaches the other.
import { onMounted, ref } from 'vue';

defineProps<{ text: string; reopens: boolean }>();
const emit = defineEmits<{ reopen: []; startOver: [] }>();
const first = ref<HTMLElement>();
onMounted(() => first.value?.querySelector('button')?.focus());
</script>

<template>
  <div class="cleared" role="alert">
    <p>{{ text }}</p>
    <div ref="first" class="answers">
      <button v-if="reopens" type="button" class="button button-primary" @click="emit('reopen')">Open my account again</button>
      <button type="button" class="button" :class="{ 'button-primary': !reopens }" @click="emit('startOver')">Start a new account</button>
    </div>
  </div>
</template>

<style scoped>
.cleared {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 32px;
}

.answers {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
