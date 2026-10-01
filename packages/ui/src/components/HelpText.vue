<script setup lang="ts">
// [UI-60] Help text with `code` in backticks and, outside code, keys in braces ({Enter}).
import { computed } from 'vue';

const props = defineProps<{ text: string }>();
const parts = computed(() => props.text.split('`').flatMap((t, i): { t: string; kind: 'text' | 'code' | 'key' }[] => {
  if (i % 2 === 1) return [{ t, kind: 'code' }];
  return t.split(/\{([^}]+)\}/).map((u, j) => ({ t: u, kind: j % 2 === 1 ? 'key' : 'text' }));
}));
</script>

<template>
  <span><template v-for="(p, i) in parts" :key="i"><code v-if="p.kind === 'code'" class="help-code">{{ p.t }}</code><kbd v-else-if="p.kind === 'key'">{{ p.t }}</kbd><template v-else>{{ p.t }}</template></template></span>
</template>
