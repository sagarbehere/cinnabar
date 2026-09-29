<script setup lang="ts">
// [UI-60] Help text with `code` in backticks.
import { computed } from 'vue';

const props = defineProps<{ text: string }>();
const parts = computed(() => props.text.split('`').map((t, i) => ({ t, code: i % 2 === 1 })));
</script>

<template>
  <span><template v-for="(p, i) in parts" :key="i"><code v-if="p.code" class="help-code">{{ p.t }}</code><template v-else>{{ p.t }}</template></template></span>
</template>
