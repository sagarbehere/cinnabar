<script setup lang="ts">
// [PROP-08] [PROP-24] A sentence naming one piece of code beside the person's own text: that piece as code, the rest
// as typed (`code-span.ts`).
import { computed } from 'vue';
import { codeSpan } from '../logic/code-span';

const props = defineProps<{ text: string }>();
const parts = computed(() => codeSpan(props.text));
</script>

<template>
  <span
    >{{ parts.before }}<code v-if="parts.code !== null" class="help-code">{{ parts.code }}</code
    >{{ parts.after }}</span
  >
</template>
