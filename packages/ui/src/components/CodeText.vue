<script setup lang="ts">
// [PROP-08] [PROP-24] A sentence naming one piece of code beside the person's own text: that piece as code, the rest as
// typed, kept apart by core (`CodeSentence`), so nothing the person typed is read as code.
import type { CodeSentence } from '@cinnabar/core';

defineProps<{ sentence: CodeSentence }>();
</script>

<template>
  <span
    >{{ sentence.before }}<code class="help-code">{{ sentence.code }}</code
    >{{ sentence.after }}</span
  >
</template>
